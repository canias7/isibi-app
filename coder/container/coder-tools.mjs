// CODER'S FILE AND WEB TOOLS (owner, 2026-11-05: "you can add all of this").
// Read, Edit, Write, Grep, Glob and WebFetch, like Claude Code's. (Web search is
// Grok's own, on xAI's side: no free search, owner 2026-11-05.)
//
// They run the same way as Coder's bash commands: as the unprivileged `dev`
// user, in the project's folder, with a bare environment (the agent calls
// `node coder-tools.mjs <base64 JSON>` through the same exec). So a tool can do
// nothing a bash command could not; they are just tidier and safer to use.
// File tools stay inside the project folder.
import { isMemoryPath, stampModified, utf8Cut, utf8Size } from "./memory-files.mjs";
import { readFile, writeFile, mkdir, realpath, stat, lstat, unlink, open as openFile, mkdtemp, rm, readdir, rename, chmod, chown } from "node:fs/promises";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { isUtf8 } from "node:buffer";
import { resolve, dirname, relative, isAbsolute, sep, extname, join, normalize, basename, delimiter } from "node:path";
import { tmpdir, homedir } from "node:os";
import { spawn } from "node:child_process";
import { psParseRequest, PS_PARSE_TIMEOUT_MS, PS_PARSE_TRIES } from "./coder-psparse.mjs";
import { grepTool, globTool } from "./coder-search.mjs";
import { plainWinPath, gitBashPath, isFullPath, winNameProblem } from "./coder-winpath.mjs";
import { isKeyPath, KEY_REFUSED } from "./coder-keyfiles.mjs";
import { zodIssues, fromJsonSchema, failedText } from "./coder-zod.mjs";
import { secretsIn, memorySecretsRefused } from "./coder-secretscan.mjs";
import { lookup as lookupCb } from "node:dns";
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import { gateStream } from "./coder-gatestream.mjs";
import net, { isIP, BlockList } from "node:net";
import { asText, fitName } from "./coder-text.mjs";
import { isMain, dropOwnNodeEnv } from "./coder-own.mjs";
import { workflowStep } from "./coder-agents.mjs";
import { stillThere } from "./gloopy-local.mjs";

// HOW MUCH ONE READ GIVES (tool-by-tool comparison with Claude Code, 2026-11-08: Coder's read gave 400 lines and
// its answer was then cut to 12,000 characters, the middle dropped, so the middle of a long file could be missed;
// Claude Code's Read gives "at most 25,000 tokens" a call): about 100,000 characters of whole lines, so the whole
// file when it fits; a longer one comes in parts, read on with offset (limit asks for fewer lines).
export const READ_CHARS = 100_000;
/** A relative path that really climbs out ("..", "../x"); a name like "..cache" does not (audit L-machine-11). */
export const climbsOut = (x) => x === ".." || x.startsWith(".." + sep) || x.startsWith("../");
export const READ_LINES_MAX = 100_000;
// ALL OF CLAUDE CODE'S READ RULES (its tools reference, read again 2026-11-08 at the owner's word "double check it
// against claude code docs"): a whole-file read over 256 KB is refused (read a part, or grep); a part asked for with
// offset/limit that does not fit is refused too; allow_large reads the whole file, or a long range, in one call,
// "sized against the room left" (Coder's agent says how much: max_chars, at most READ_LARGE_CHARS); pictures up to
// 128 MB (they are made smaller anyway); notebooks up to 100 MB, and an error when their cells come to over 256 KB.
export const READ_WHOLE_MAX = 256 * 1024;
// (Only a safety ceiling now, under what the machine passes back for one tool answer (8 MB): the room left in the
// conversation, max_chars, decides how much an allow_large read gives, as in Claude Code. Audit M-a-11.)
export const READ_LARGE_CHARS = 7_000_000;
export const PIC_MAX_BYTES = 128 * 1024 * 1024;
export const NOTEBOOK_MAX_BYTES = 100 * 1024 * 1024;
export const NOTEBOOK_CELLS_MAX = 256 * 1024;
const ROOT = process.cwd();
/**
 * WHERE GROK'S COMMANDS ARE (the owner, 2026-11-08: "lets do it the claude code way"; tried in Claude Code: its Read takes a
 * short path from the folder a `cd` left it in, and its Grep and Glob search there and list what they find from there):
 * Coder's machine gives that folder (CODER_CWD) when it is not the project's. A short path then counts from it, and the
 * tools name files by their full paths (grep and glob: from the folder searched, as Claude Code's do). Every path is
 * still kept inside the project by `inside`.
 */
/** A missing file, named, with the folder a short path counts from (as Claude Code's Read says it). */
export const missingFile = (shown) => "no such file: " + shown + ". Note: your current working directory is " + BASE + ".";
const BASE = (() => { const c = process.env.CODER_CWD; return c && isAbsolute(c) && !c.includes("\0") ? resolve(c) : ROOT; })();

class ToolError extends Error {}
const fail = (m) => { throw new ToolError(m); };
/** The owner's additional working folders, as Coder's machine names them (CODER_WORK_DIRS, full paths, ":" between). */
// (A Mate's, CODER_DIRS_AS_CHOSEN: one that is a link by the time a file is opened is none of them. stillThere, gloopy-local.mjs. 2026-12-26.)
export const workDirs = () => String(process.env.CODER_WORK_DIRS || "").split(delimiter).filter((x) => x && isAbsolute(x) && !x.includes("\0") && (process.env.CODER_DIRS_AS_CHOSEN !== "1" || stillThere(x))).map((x) => resolve(x));

/** A path inside the project, or an error. Links that lead outside are refused too. */
/**
 * A SCRATCH FOLDER the file tools may use besides the project (the review, 2026-11-08: read's crop hint pointed at /tmp,
 * which read refused): crops and conversions go there, never into the project, so nothing in it is saved to the branch.
 * Its files are named by their whole path.
 */
// (EACH LOCAL CHAT ITS OWN, 2026-12-04: on a cloud machine one chat had the machine to itself, so one fixed folder was "the
// chat's". On the owner's computer every chat and every project shared it. The desktop app now names a folder per chat,
// /tmp/coder-scratch/<chat>, in CODER_SCRATCH; only a path of that exact shape is taken.)
export const scratchFrom = (v) => (typeof v === "string" && /^\/tmp\/coder-scratch\/[a-z0-9][a-z0-9-]{2,40}$/.test(v) ? v : "/tmp/coder-scratch");
export const SCRATCH = scratchFrom(process.env.CODER_SCRATCH);
// (On a Mac /tmp is a link to /private/tmp, and a path may be named either way.)
const SCRATCHES = process.platform === "darwin" ? [SCRATCH, "/private" + SCRATCH] : [SCRATCH];
/** A local chat (CODER_LOCAL, set by the local runner for everything it starts): the folder and its .git are the owner's own. */
const LOCAL_CHAT = process.env.CODER_LOCAL === "1";
/** A file read does not give as text (a picture, a PDF, a notebook, a binary kind): not read again after a summary. */
export function notTextKind(p) { const e = extname(String(p || "")).toLowerCase(); return !!(PIC_KINDS[e] || e === ".pdf" || e === ".ipynb" || binaryExt(p)); }
/** A NULL BYTE in a path or pattern (Claude Code's errors page: "Read file_path cannot contain null bytes (\0). Remove
 * the null byte and try again."): no file system or search tool takes one. */
const noNul = (s, what) => { if (hasNul(s)) fail(what + " cannot contain null bytes (\\0). Remove the null byte and try again."); };
/**
 * A NULL BYTE, OR THE TEXT \u0000 STANDING FOR ONE (2026-11-27: a model that escapes its JSON twice sends the six characters
 * `\u0000`, which Claude Code's JSON reading turns into the byte itself before its check).
 */
export const hasNul = (s) => { const t = String(s ?? ""); return t.includes("\0") || /\\u0000/i.test(t); };
/** Claude Code's tool and argument names for Coder's file tools, as its null-byte error names them ("Read file_path …"). */
const CC_PATH_NAME = { read: "Read file_path", write: "Write file_path", edit: "Edit file_path", notebook_edit: "NotebookEdit notebook_path", search: "Grep path" };
export const nulPathName = (tool) => CC_PATH_NAME[tool] || (tool ? tool + " path" : "the path");
/**
 * A PATH AS CLAUDE CODE 2.1.325'S FILE TOOLS OPEN IT (its St: its Read, Write, Edit and LSP take their path with it before
 * they use it, as its Grep and Glob take theirs, coder-search.mjs fullPath; round 6, 2026-11-14, the owner: "do what claude
 * code does"): trimmed; `~` and `~/…` the home folder; a full one made plain (a `/` at its end kept); a short one from where
 * Grok's commands are (BASE); an empty one, that folder. Coder had taken it as written ("~/notes.md" a folder named "~" in
 * the project, " a.txt" a file whose name starts with a space). Coder's machine runs this script with the AI's own home.
 */
export function toolPath(p) {
  // (A device-prefixed drive path, \\?\C:\x, as the plain drive path: coder-winpath.mjs, 2026-12-19.)
  const n = gitBashPath(plainWinPath(String(p ?? "").trim()));
  if (!n) return BASE;
  const home = process.env.HOME || homedir();
  if (n === "~") return home;
  if (n.startsWith("~/")) return join(home, n.slice(2));
  return isAbsolute(n) ? normalize(n) : resolve(BASE, n);
}
/** This call may use a path outside the working folders: the owner allowed it on a card (Coder's loop's `outside`). */
let OUTSIDE_OK = false;
const OUTSIDE_FOR = new Set(["read", "search", "lsp", "write", "edit", "notebook_edit"]);
export const allowOutside = (v) => { OUTSIDE_OK = v === true; };
async function inside(p, { mustExist = false, tool = "", output = false } = {}) {
  if (typeof p !== "string" || !p.trim()) fail("give a path");
  // Named by its tool and argument, as Claude Code's are ("Read file_path cannot contain null bytes …"): write's so far
  // (the owner, 2026-11-09, write's docs pass); the other tools keep "the path" until their turn.
  noNul(p, nulPathName(tool));
  // A short path counts from where Grok's commands are (BASE); trimmed, and ~ is the home folder, as Claude Code's tools take
  // a path (toolPath, round 6).
  const abs = toolPath(p);
  // CODER'S OWN MEMORY FILE (owner, 2026-11-06): the one file outside the project
  // the file tools may open, so remembering doesn't show a failed step. Only that
  // exact path, and never through a link.
  const mem = process.env.CODER_MEMORY_FILE;
  // (And its topic files beside it, one per memory, as Claude Code's memory folder: memory-files.mjs, audit M-f-17.)
  if (mem && isAbsolute(mem) && isMemoryPath(abs, mem)) {
    let st = null; try { st = await lstat(abs); } catch { /* not made yet */ }
    if (st && !st.isFile()) fail("the memory file is not a plain file");
    if (!st && mustExist) fail("no such file: " + abs);
    return { abs, rel: abs };
  }
  // THE CHAT'S PLAN FILE (coder-plan.mjs; the owner, 2026-11-14: "Do all the talk to you tools execpt for the notify one";
  // Claude Code: "Plan files for current session are allowed for writing", and for reading): kept by Coder's machine outside
  // the project, opened only by that exact path (CODER_PLAN_FILE), and never through a link.
  const plan = process.env.CODER_PLAN_FILE;
  if (plan && isAbsolute(plan) && abs === resolve(plan)) {
    let st = null; try { st = await lstat(abs); } catch { /* not written yet */ }
    if (st && !st.isFile()) fail("the plan file is not a plain file");
    if (!st && mustExist) fail("no such file: " + abs);
    // (One in the project, in the repository's plansDirectory folder, is kept inside it as any file of the project is, below,
    // and is no hard link: Claude Code 2.1.325, "a write that can't be shown to stay inside the project is now refused".)
    const inProject = relative(ROOT, abs);
    if (climbsOut(inProject) || isAbsolute(inProject)) return { abs, rel: abs };
    if (st && st.nlink !== 1) fail("the plan file is not a plain file");
  }
  // THE CHAT'S OWN COMMAND OUTPUT, TO READ (the live test after deploy 75): a background command's log and a long output's
  // saved file are named to Coder by their full path, to read or search (Claude Code's Read opens its output files), but
  // read refused them as outside the project. read and grep (`output`) may open what is in those folders (Coder's machine
  // names them in CODER_OUTPUT_DIRS), never through a link out of them; no tool writes there.
  if (output) {
    for (const d of String(process.env.CODER_OUTPUT_DIRS || "").split(delimiter).filter((x) => x && isAbsolute(x))) {
      const x = relative(d, abs);
      if (!x || climbsOut(x) || isAbsolute(x)) continue;
      let real = "";
      try { real = await realpath(abs); } catch { fail("no such file: " + abs); }
      const r2 = relative(await realpath(d).catch(() => d), real);
      if (!r2 || climbsOut(r2) || isAbsolute(r2)) fail("that path leads outside the project");
      return { abs, rel: abs };
    }
  }
  // THE CHAT'S OTHER REPOSITORIES (2026-11-06, like Claude Code's several repos
  // in one session): their folders, next to this one, count as inside too.
  const holds = (r) => { const x = relative(r, abs); return !climbsOut(x) && !isAbsolute(x); };
  const roots = [ROOT, ...SCRATCHES, ...String(process.env.CODER_EXTRA_ROOTS || "").split(delimiter).filter((x) => x && isAbsolute(x))];
  // A PATH OUTSIDE THE WORKING FOLDERS THE OWNER ALLOWED ON A CARD (Claude Code asks before Read, Grep, Glob, Write or Edit
  // work outside its working directories, then does it; the spreadsheet's rows 139, 256 and 408, 2026-11-24): this one call
  // may use it, as the machine's unprivileged user. Coder's loop sets `outside` on the request only after the owner's yes.
  if (OUTSIDE_OK && OUTSIDE_FOR.has(tool) && !roots.some(holds) && !workDirs().some(holds)) {
    if (mustExist) { try { await lstat(abs); } catch { fail(missingFile(abs)); } }
    return { abs, rel: abs };
  }
  // THE OWNER'S ADDITIONAL WORKING FOLDERS (Claude Code's additionalDirectories; round 3, 2026-11-14): Coder's machine names
  // them (CODER_WORK_DIRS), and they count as inside too, as Claude Code's "Files in additional directories follow the same
  // permission rules as the original working directory" (they had been refused as outside the project, while Coder was told to
  // work in them). The innermost one that holds the path is its own.
  const work = workDirs().filter(holds).sort((x, y) => y.length - x.length);
  const home = roots.find(holds) || work[0] || ROOT;
  const rel = relative(home, abs);
  if (climbsOut(rel) || isAbsolute(rel)) fail("that path is outside the project");
  // READING .git IS ALLOWED (round 6, 2026-11-21, the owner: "do how Claude Code does it"): Claude Code's Read opens files in
  // .git (.git/HEAD, .git/config); only writes there are protected. So the read tool may look in; write, edit and every
  // other tool are still kept out. SO MAY GREP AND GLOB ("search", batch 6, M-a-33, tried on Claude Code's own tools: its Grep
  // searches a path inside .git it is given, and its Glob lists .git like any hidden folder).
  // (IN A LOCAL CHAT a write or an edit in .git is the owner's to allow, 2026-12-04: the reference app asks first, as for any
  // protected path, and then writes; Coder's loop asks on its card before the call comes here. On a cloud machine Coder
  // owned the git folder, and the tools never wrote there.)
  const gitGuard = tool !== "read" && tool !== "search";
  const gitShut = gitGuard && !LOCAL_CHAT;
  // A .git THAT IS A GITFILE (live test, 2026-11-21: read of .git/HEAD gave "no such file"): on Coder's machine the chat's
  // git folder lives outside the work tree (server.mjs gitDirFor, GIT_ROOT/<the folder's name>), and the work tree's .git is
  // a file, "gitdir: <that folder>". Read follows it, as git does, to that folder only: named by the folder's own name (never
  // another chat's), never out of it through a link, and nothing named for credentials.
  if (!gitGuard && rel.split(sep)[0] === ".git") {
    const hereGit = join(home, ".git");
    const st = await lstat(hereGit).catch(() => null);
    if (st && st.isFile()) {
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(await readFile(hereGit, "utf8").catch(() => ""));
      const gd = m ? m[1] : "";
      if (!gd || !isAbsolute(gd) || basename(normalize(gd)) !== basename(home)) fail("the .git folder is off limits");
      const rest = relative(hereGit, abs);
      if (rest.split(sep).some((x) => /credential/i.test(x))) fail("the .git folder is off limits");
      const target = rest ? join(normalize(gd), rest) : normalize(gd);
      let real = "";
      try { real = await realpath(target); } catch { if (mustExist) fail(missingFile(SCRATCHES.includes(home) || BASE !== ROOT || !roots.includes(home) ? abs : rel)); return { abs: target, rel }; }
      const gdReal = await realpath(gd).catch(() => gd);
      const r2 = relative(gdReal, real);
      if (climbsOut(r2) || isAbsolute(r2)) fail("that path leads outside the project");
      return { abs: real, rel: SCRATCHES.includes(home) || BASE !== ROOT || !roots.includes(home) ? abs : rel };
    }
  }
  if (gitShut && rel.split(sep)[0] === ".git") fail("the .git folder is off limits");
  // SIGN-IN FILES ARE NEVER WRITTEN, ANYWHERE (batch 8 W3, 2026-12-09; the reference app's changelog: its file tools refuse to
  // write to sign-in files such as .credentials.json, not only inside .git): Write, Edit and NotebookEdit.
  if (gitGuard && CREDENTIAL_FILES.has(basename(abs).toLowerCase())) fail("Refusing to write " + rel + ": it is a sign-in (credentials) file. Change it yourself if it needs changing.");
  // (Never the .git folder of any of them that holds it: a working folder around the project, or inside another one.)
  if (gitShut && [...roots, ...work].some((r) => holds(r) && relative(r, abs).split(sep)[0] === ".git")) fail("the .git folder is off limits");
  // How the file is named in the tool's answer: from the project's folder, or by its full path when the commands are in
  // another folder (or it is in the scratch folder, or one of the owner's working folders).
  const shown = SCRATCHES.includes(home) || BASE !== ROOT || !roots.includes(home) ? abs : rel;
  // The deepest part that exists must really be inside (no link out of the project).
  let probe = abs;
  for (;;) {
    try {
      const real = await realpath(probe);
      const rootReal = await realpath(home);
      const r2 = relative(rootReal, real);
      if (climbsOut(r2) || isAbsolute(r2)) {
        // A LINK THAT LEAVES ITS FOLDER IS JUDGED BY WHERE IT LANDS (owner, 2026-12-14; the tool audit's YELLOW-3: the link
        // was refused, "that path leads outside the project", while the same outside file by its own path was read, or
        // written after its card). Claude Code's permissions docs, "Symlinks": "the permission check covers two paths: the one
        // Claude requested and the file it resolves to".
        //  - It lands in another of the chat's working folders: inside, as any path there (no card: a linked folder the
        //    person added, a monorepo's linked package).
        //  - The path to write is itself the link: Write and Edit "refuse the write and direct Claude to the link's target",
        //    wherever it points.
        //  - It lands outside every working folder: an outside path. Coder's loop asks on a card that names the landing
        //    place (a write; "the prompt names the path the write resolves to", and no whole-tool allow, Always allow or
        //    Accept edits approves it), then sends the call again with `outside`; a read goes ahead as an outside read does.
        const lands = probe === abs ? real : join(real, relative(probe, abs));
        let within = false;
        for (const d of [...roots, ...workDirs()]) {
          const x = relative(await realpath(d).catch(() => d), lands);
          if (climbsOut(x) || isAbsolute(x)) continue;
          if (gitShut && x.split(sep)[0] === ".git") fail("the .git folder is off limits");
          within = true;
          break;
        }
        if (!within) {
          if (["write", "edit", "notebook_edit"].includes(tool) && (await lstat(abs).then((s) => s.isSymbolicLink(), () => false))) fail("Refusing to write " + (abs === ROOT || abs.startsWith(ROOT + sep) ? shown : abs) + ": it is a symbolic link. Write to the link's target path instead: " + showPath(real) + ".");
          if (!(OUTSIDE_OK && OUTSIDE_FOR.has(tool))) fail("that path leads outside the project");
        }
        break;
      }
      // (Nor the .git folder reached through a link: where the path really lands counts. Audit I28.)
      if (gitShut && r2.split(sep)[0] === ".git") fail("the .git folder is off limits");
      break;
    } catch (e) {
      if (e instanceof ToolError) throw e;
      // (Links in a loop: Claude Code's "Refusing to read <path>: where it leads on disk could not be determined".)
      if (mustExist && tool === "read" && probe === abs && e && e.code === "ELOOP") fail("Refusing to read " + shown + ": where it leads on disk could not be determined (a link on the way could not be examined, or the links do not resolve).");
      // WHERE A SHORT PATH STARTS, said with it (the owner, 2026-11-08: "Ok do those fixes too"; Claude Code's Read,
      // tried side by side: "File does not exist. Note: your current working directory is /home/user/cc-test4."), so a
      // path given from the wrong folder is seen as such.
      if (mustExist) fail(missingFile(shown));
      const up = dirname(probe);
      if (up === probe) break;
      probe = up;
    }
  }
  return { abs, rel: shown };
}

// THE AUDIT (2026-11-05): huge files would fill the memory, and binary ones come out as garbage (and editing corrupts them).
export const READ_MAX_BYTES = 20 * 1024 * 1024;
// EDIT TAKES MUCH BIGGER FILES (edit, tool 3, 2026-11-09: Claude Code's Edit takes files up to about 1 GiB, "Fixed a
// potential out-of-memory crash when the Edit tool was used on very large files (>1 GiB)"; Coder's stopped at 5 MB). One
// JavaScript string holds about 512 MB, so 256 MB is where it stops here.
export const EDIT_MAX_BYTES = 256 * 1024 * 1024;
/** A UTF-16 TEXT FILE starts with a byte-order mark: FF FE (little-endian) or FE FF (big-endian). */
const utf16Of = (b) => (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe ? "le" : b.length >= 2 && b[0] === 0xfe && b[1] === 0xff ? "be" : "");
/**
 * A FILE'S TEXT AS READ SHOWS IT: UTF-8, or UTF-16LE when it starts with its byte-order mark, FF FE (Claude Code 2.1.299:
 * "Fixed Read garbling UTF-16LE files with a byte-order mark"; Windows tools often write them). Bytes that do not decode show
 * as U+FFFD, as in Claude Code ("the character Read shows Claude in place of bytes it can't decode"). A big-endian file
 * (FE FF) is read as UTF-8 too, as Claude Code 2.1.325 reads it, with its note (notTextNote; round 4): Coder had read it
 * as UTF-16.
 */
export function fileText(buf) {
  if (utf16Of(buf) === "le") return buf.subarray(2).toString("utf16le");
  // (UTF-16LE with no mark, 2026-12-22: shown as its words, with the note for NUL bytes; it was shown as "h\0e\0l\0l\0o\0", with
  // every line number doubled by the stray bytes. Claude Code 2.1.355, tried side by side. write and edit still refuse it.)
  if (looksUtf16le(buf)) return buf.subarray(0, buf.length - (buf.length % 2)).toString("utf16le");
  return buf.toString("utf8");
}
/** Whether bytes with no byte-order mark read as UTF-16LE: in the first 8,000, a NUL second byte for most letters, next to none first. */
function looksUtf16le(buf) {
  if (buf.length < 4 || utf16Of(buf) || !buf.subarray(0, 8000).includes(0)) return false;
  const n = Math.min(8000, buf.length - (buf.length % 2));
  let first = 0, second = 0;
  for (let i = 0; i < n; i += 2) { if (buf[i] === 0) first++; if (buf[i + 1] === 0) second++; }
  return second / (n / 2) > 0.7 && first / (n / 2) < 0.02;
}
/**
 * A FILE THE FILE TOOLS DO NOT TAKE FOR TEXT (Claude Code 2.1.325, its raw program, read on 2026-11-14, round 4; the owner:
 * yes): UTF-16 big-endian (it starts FE FF), NUL bytes in its first 8,000 bytes, or not valid UTF-8; a UTF-16LE file behind
 * its byte-order mark is text. Its kind (Claude Code's own names), or "" for text. read shows such a file with a note after
 * its lines (notTextNote); write and edit refuse it, nothing written (notTextRefused).
 */
export function notTextOf(buf, size = null) {
  // (UTF-16LE with a byte left over at its end, 2026-12-22: an edit saved it without that byte. `size`: the file's, when these are only its first bytes.)
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return (size ?? buf.length) % 2 ? "utf16odd" : "";
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return "utf16be";
  if (buf.subarray(0, 8000).includes(0)) return "nul";
  return isUtf8(buf) ? "" : "not_utf8";
}
const NOT_TEXT_WHY = {
  // (Claude Code 2.1.355's words for these two, which also name damaged UTF-8: 2026-12-22.)
  not_utf8: "is not valid UTF-8: it uses a legacy encoding such as Windows-1252, Shift-JIS or GBK, it is UTF-8 with damaged or cut-off characters, or it is binary",
  nul: "has NUL bytes in its first 8 KB: binary data, UTF-32, UTF-16 without a byte-order mark, or text with embedded NULs",
  utf16be: "is UTF-16 big-endian (it starts FE FF), which these tools cannot write",
};
/**
 * A FOLDER, NOT A FILE (Claude Code's docs: "Read only reads files, not directories. Claude lists directory contents with
 * a shell command such as ls"). Named by its full path, as Claude Code's Read names it ("EISDIR: illegal operation on a
 * directory, read '/home/user'", tried 2026-11-08), so the project's own folder (`.`) is never a blank (the live
 * comparison, 2026-11-08: "error:  is a folder"); with how to see what is in it (the owner: "ur suggestion yes").
 */
const folderError = (abs) => abs + " is a folder, not a file: list what is in it with glob, or a command such as ls";
async function plainText(abs, rel, max, tooBig = "use bash (head, tail, sed -n) for parts of it", { anyBytes = false } = {}) {
  const st = await stat(abs);
  if (st.isDirectory()) fail(folderError(abs));
  if (st.size > max) fail(rel + " is " + Math.round(st.size / 1048576) + " MB, too big for this tool; " + tooBig);
  const fh = await openFile(abs, "r");
  try { const b = Buffer.alloc(Math.min(8192, st.size)); await fh.read(b, 0, b.length, 0); if (!anyBytes && b.includes(0)) fail(rel + " is a binary file (not text): see what it is with `file " + shq(rel) + "`, then use a command or a script that reads that kind of file"); } finally { await fh.close(); }
}
// ── PICTURES, PDFs AND NOTEBOOKS (owner item 1, 2026-11-07), like Claude Code's Read (its docs: it
// "reads images (PNG, JPG, …) and presents them visually", "reads PDFs via the pages parameter (max 20
// pages per request; required for PDFs over 10 pages)" and "reads Jupyter notebooks (.ipynb) as cells
// with outputs"). Grok takes JPG and PNG pictures (xAI's docs, read 2026-11-07), so any other kind is
// made a PNG first, and a big one smaller. A tool answers in text, so its pictures follow a mark that
// the agent takes them from (coder-agent.mjs), to show Grok beside the answer. A text file's answer
// never starts with the mark: each of its lines starts with its number.
export const PICS_MARK = "\u0000coder-pictures\u0000";
/** All of one read's pictures, as base64: the machine passes on at most 1 MB of a command's output. */
// What one read's pictures may come to (base64): up to 20 PDF pages, each as a picture, under what Coder's machine
// passes on for a file tool's answer (TOOL_OUTPUT_MAX, 8 MB, in server.mjs).
export const PICS_BUDGET = 6_000_000;
/** One picture at most (base64), as before: a job keeps up to 24, and a request to Grok through Coder's server is at most 30 MB. */
export const PIC_ONE_MAX = 900_000;
/** A PDF's pages: at most this many at a time, and `pages` is needed past PDF_PAGES_FREE (as Claude Code's Read). */
export const PDF_PAGES_MAX = 20, PDF_PAGES_FREE = 10;
/** The text of a PDF's pages, or a notebook's cells, in one read. */
export const READ_TEXT_MAX = READ_CHARS;
/**
 * The picture kinds read shows, by the file's ending (ImageMagick is told which: it never guesses from the contents).
 * Claude Code 2.1.325's own (its Read's image kinds, png, jpg, jpeg, gif and webp, and PDFs; round 6, the owner, 2026-11-14:
 * "do what claude code does"): .bmp, .tif and .tiff are on its list of binary kinds, which its Read refuses before its hooks
 * ("This tool cannot read binary files. The file appears to be a binary .bmp file. …"), so Coder's read refuses them too.
 */
export const PIC_KINDS = { ".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".gif": "gif", ".webp": "webp" };
/**
 * A picture's longest side once shown (a bigger one is made smaller first; then smaller still should it not fit).
 * 2000 like Claude Code's (the owner, 2026-11-08: "Yea fix those 4"; tried side by side: a 6000×4000 picture was
 * "displayed at 2000x1333"); 1600 before.
 */
export const PIC_SIDES = [2000, 1600, 1200, 800];

/** Runs a program (no shell) with `input` on its stdin: { code, out (Buffer), err }; code -2 when it is not installed. */
function runProg(cmd, args, { input = null, timeoutMs = 40_000, max = 30 * 1024 * 1024 } = {}) {
  return new Promise((done) => {
    let p;
    // Never in the project's folder (the review, 2026-11-08: a read must not run the repository's code, as Python did
    // with a pypdf.py of the repo's): every path given to these programs is whole.
    try { p = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"], cwd: tmpdir() }); } catch { return done({ code: -2, out: Buffer.alloc(0), err: "" }); }
    const out = [], err = []; let size = 0, over = false;
    const timer = setTimeout(() => { try { p.kill("SIGKILL"); } catch { /* gone */ } }, timeoutMs);
    p.stdout.on("data", (b) => { size += b.length; if (size > max) { over = true; try { p.kill("SIGKILL"); } catch { /* gone */ } } else out.push(b); });
    p.stderr.on("data", (b) => { if (err.length < 20) err.push(b); });
    p.on("error", (e) => { clearTimeout(timer); done({ code: e && e.code === "ENOENT" ? -2 : -1, out: Buffer.alloc(0), err: String((e && e.message) || e) }); });
    p.on("close", (code) => { clearTimeout(timer); done({ code: over ? -1 : code, out: Buffer.concat(out), err: Buffer.concat(err).toString("utf8").replace(/\s+/g, " ").trim().slice(0, 300) }); });
    p.stdin.on("error", () => { /* it stopped reading */ });
    p.stdin.end(input || undefined);
  });
}

/**
 * POWERSHELL'S PARSER, FOR CODER'S CHECKS (Bash docs pass 7; coder-psparse.mjs): Claude Code's parse script, run with
 * pwsh the way Claude Code runs it, as this machine's AI user (as Claude Code runs it as you, never as the machine's
 * admin) and never in the project's folder; tried twice, each try timed (Claude Code's CLAUDE_CODE_PWSH_PARSE_TIMEOUT_MS,
 * 5 s; here CODER_PWSH_PARSE_TIMEOUT_MS). What pwsh did goes back as JSON, for psParseResult.
 */
async function toolPsParse({ command = "", timeoutMs = 0 } = {}) {
  const req = psParseRequest(String(command));
  if (req.fail) return JSON.stringify({ fail: req.fail });
  const t = Number(timeoutMs) > 0 ? Math.min(Number(timeoutMs), 60_000) : PS_PARSE_TIMEOUT_MS;
  let last = {};
  for (let i = 0; i < PS_PARSE_TRIES; i++) {
    last = await new Promise((done) => {
      let p, timedOut = false, size = 0;
      // (The PowerShell this computer has, by its full path when the runner found one: pwsh.exe, or Windows PowerShell 5.1's
      // powershell.exe, whose parser reads the same script. 2026-12-05.)
      try { p = spawn(process.env.CODER_PWSH || "pwsh", req.args, { stdio: ["pipe", "pipe", "pipe"], cwd: tmpdir(), windowsHide: true }); } catch (e) { return done({ spawnError: String((e && e.message) || e) }); }
      const out = [], err = [];
      const timer = setTimeout(() => { timedOut = true; try { p.kill("SIGKILL"); } catch { /* gone */ } }, t);
      p.stdout.on("data", (b) => { size += b.length; if (size <= 16 * 1024 * 1024) out.push(b); });
      p.stderr.on("data", (b) => { if (err.length < 20) err.push(b); });
      p.on("error", (e) => { clearTimeout(timer); done(e && e.code === "ENOENT" ? { noPwsh: true } : { spawnError: String((e && e.message) || e) }); });
      p.on("close", (code) => { clearTimeout(timer); done({ code: timedOut ? null : code, timedOut, timeoutMs: t, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8").slice(0, 2000) }); });
      p.stdin.on("error", () => { /* it stopped reading */ });
      p.stdin.end(req.input);
    });
    if (last.noPwsh || last.code === 0) break;
  }
  return JSON.stringify(last);
}

/** A PNG's, JPEG's, GIF's or WebP's width and height, from its first bytes (null for anything else). */
export function picSize(b) {
  if (!Buffer.isBuffer(b) || b.length < 24) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  // (A GIF and a WebP, round 5's fix: the owner may attach those too.)
  if (b.toString("latin1", 0, 6) === "GIF87a" || b.toString("latin1", 0, 6) === "GIF89a") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" && b.length >= 30) {
    const chunk = b.toString("latin1", 12, 16);
    if (chunk === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L" && b[20] === 0x2f) { const bits = b.readUInt32LE(21); return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 }; }
    if (chunk === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    return null;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** What a picture's bytes really are ("png", "jpeg", "gif", "webp"), or "" for anything else: a picture saved under another kind's name (a PNG called shot.jpg) is common. */
export function picKind(b) {
  if (!Buffer.isBuffer(b) || b.length < 12) return "";
  if (b.readUInt32BE(0) === 0x89504e47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (/^GIF8[79]a/.test(b.toString("latin1", 0, 6))) return "gif";
  return b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" ? "webp" : "";
}

/**
 * GROK'S SMALLEST PICTURE (round 5 of the live test, 2026-11-12: xAI refuses a picture under 8 pixels a side, "Image
 * dimensions 1x1 are too small. Both width and height must be at least 8 pixels.", or under 512 pixels in all, "Image has
 * 64 total pixels (8x8), which is below the minimum of 512 pixels.", and the whole turn ended, "The AI could not be
 * reached"). For a smaller one, how to make it fit: each pixel made a block `scale` wide (nothing blurred), then a white
 * margin up to `w`×`h` where a side is still short; null when it fits as it is.
 */
export const PIC_MIN_SIDE = 8, PIC_MIN_PIXELS = 512;
export function picMinFit(w, h) {
  if (!(w > 0 && h > 0) || (w >= PIC_MIN_SIDE && h >= PIC_MIN_SIDE && w * h >= PIC_MIN_PIXELS)) return null;
  let scale = Math.max(Math.ceil(PIC_MIN_SIDE / Math.min(w, h)), Math.ceil(Math.sqrt(PIC_MIN_PIXELS / (w * h))));
  scale = Math.max(1, Math.min(scale, Math.floor(PIC_SIDES[0] / Math.max(w, h))));
  const W = Math.max(w * scale, PIC_MIN_SIDE);
  const H = Math.max(h * scale, PIC_MIN_SIDE, Math.ceil(PIC_MIN_PIXELS / W));
  return { scale, w: W, h: H };
}

/**
 * HOW TO GET A PROGRAM THIS COMPUTER LACKS (2026-12-04, local chats: the messages named what was missing and
 * stopped there). Poppler's in the reference app's own words (its Read: "install it with `brew install poppler` on macOS or
 * `apt-get install poppler-utils` on Debian and Ubuntu. On Windows and other platforms, install a poppler build that puts
 * `pdftoppm` on your `PATH`").
 */
export function installHint(what, platform = process.platform) {
  if (what === "poppler") return platform === "darwin" ? "install it with `brew install poppler`" : platform === "win32" ? "install a poppler build that puts `pdftoppm` on your PATH" : "install it with `apt-get install poppler-utils`";
  return platform === "darwin" ? "install it with `brew install imagemagick`" : platform === "win32" ? "install it with `winget install ImageMagick.ImageMagick`" : "install it with `apt-get install imagemagick`";
}
/**
 * PICTURES WITHOUT ANYTHING TO INSTALL (2026-12-04; the reference app "resizes and recompresses large images" itself). ImageMagick
 * when the computer has it: `convert`, or version 7's `magick` (the only name tried on Windows, where `convert` is a disk
 * tool). Without it, on a Mac, the system's own `sips` (in every macOS), through files in a temporary folder of the read's own.
 * `{ code: -2 }` when the computer has neither.
 */
const NO_PROG = () => ({ code: -2, out: Buffer.alloc(0), err: "" });
export async function magick(args, opts = {}, { run = runProg, platform = process.platform } = {}) {
  for (const cmd of platform === "win32" ? ["magick"] : ["convert", "magick"]) { const r = await run(cmd, args, opts); if (r.code !== -2) return r; }
  return NO_PROG();
}
export async function sips(buf, kind, ops, to, { run = runProg, platform = process.platform, quality = 85, timeoutMs = 40_000 } = {}) {
  if (platform !== "darwin") return NO_PROG();
  const dir = await mkdtemp(join(tmpdir(), "coder-pic-"));
  try {
    const src = join(dir, "in." + (kind === "jpeg" ? "jpg" : kind)), out = join(dir, "out." + (to === "jpeg" ? "jpg" : "png"));
    await writeFile(src, buf);
    const r = await run("/usr/bin/sips", ["-s", "format", to, ...(to === "jpeg" ? ["-s", "formatOptions", String(quality)] : []), ...ops, src, "--out", out], { timeoutMs });
    if (r.code !== 0) return { code: r.code, out: Buffer.alloc(0), err: r.err || "" };
    return { code: 0, out: await readFile(out).catch(() => Buffer.alloc(0)), err: "" };
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
/** A picture made at most `side` on its longest side, as `to` (png or jpeg): ImageMagick, else a Mac's sips. */
async function picShrink(buf, kind, side, to, o) {
  const first = kind === "gif" || kind === "tiff" ? "[0]" : "";
  const r = await magick([kind + ":-" + first, "-auto-orient", "-colorspace", "sRGB", "-resize", side + "x" + side + ">", "-strip", ...(to === "jpeg" ? ["-background", "white", "-flatten", "-quality", "85"] : []), to + ":-"], { input: buf }, o);
  if (r.code !== -2) return r;
  // (sips -Z makes a smaller picture bigger too, so it is asked only for one that is over the side.)
  const s = picSize(buf);
  return sips(buf, kind, !s || Math.max(s.w, s.h) > side ? ["-Z", String(side)] : [], to, o);
}
/** A picture smaller than Grok takes, enlarged as picMinFit says (sips smooths where ImageMagick makes blocks). */
async function picEnlarge(buf, kind, s, fit, to, o) {
  const e = await magick([kind + ":-" + (kind === "gif" ? "[0]" : ""), "-scale", fit.scale * 100 + "%", "-background", "white", "-gravity", "center", "-extent", fit.w + "x" + fit.h, ...(to === "jpeg" ? ["-quality", "85"] : []), to + ":-"], { input: buf }, o);
  if (e.code !== -2) return e;
  return sips(buf, kind, ["-z", String(s.h * fit.scale), String(s.w * fit.scale), "-p", String(fit.h), String(fit.w), "--padColor", "FFFFFF"], to, o);
}
/**
 * A PICTURE AS GROK TAKES IT: { type, data (base64), w, h, bytes } within `budget` base64 characters, or { why }.
 * Through ImageMagick, from stdin with its kind named (never a file name it could read more into); without
 * ImageMagick, a PNG or JPEG as it is when it fits. One smaller than Grok takes is enlarged (picMinFit), or, without
 * ImageMagick, not shown, with why.
 */
export async function asPicture(buf, kind, budget = PICS_BUDGET, o = {}) {
  const hint = installHint("imagemagick", o.platform);
  kind = picKind(buf) || kind;
  const done = (type, b) => ({ type, data: b.toString("base64"), ...(picSize(b) || {}), bytes: b.length });
  const tiny = (s) => "it is " + s.w + "×" + s.h + " pixels, smaller than Grok takes (at least " + PIC_MIN_SIDE + " a side and " + PIC_MIN_PIXELS + " in all)";
  for (const side of PIC_SIDES) {
    for (const to of kind === "jpeg" ? ["jpeg"] : ["png", "jpeg"]) {
      const r = await picShrink(buf, kind, side, to, o);
      if (r.code === -2) {
        const s = picSize(buf);
        if (s && picMinFit(s.w, s.h)) return { why: tiny(s) + ", and this computer has no ImageMagick to enlarge it (" + hint + ")" };
        // (Not a picture at all, a text file with a picture's name: the AI refuses such a message, and the chat with it.)
        if (!s) return { why: "it could not be opened as a picture" };
        if ((kind === "png" || kind === "jpeg") && Math.ceil(buf.length / 3) * 4 <= budget) return done("image/" + kind, buf);
        return { why: (kind === "png" || kind === "jpeg" ? "it is too big to show as it is, and this computer has no ImageMagick to make it smaller" : "this computer has no ImageMagick to turn a " + kind.toUpperCase() + " into a PNG") + " (" + hint + ")" };
      }
      if (r.code !== 0 || !r.out.length) return { why: "it could not be opened as a picture" + (r.err ? " (" + r.err + ")" : "") };
      let out = r.out;
      const s = picSize(out), fit = s && picMinFit(s.w, s.h);
      if (fit) {
        const e = await picEnlarge(out, to, s, fit, to, o);
        if (e.code !== 0 || !e.out.length) return { why: tiny(s) + ", and it could not be enlarged" };
        out = e.out;
      }
      if (Math.ceil(out.length / 3) * 4 <= budget) return done("image/" + to, out);
    }
  }
  return { why: "it is too big to show, even made smaller" };
}

const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
const withPics = (text, pictures, extra = {}) => (pictures.length ? PICS_MARK + JSON.stringify({ text, pictures: pictures.map((p) => ({ type: p.type, data: p.data })), ...extra }) : text);
/**
 * A SMALL COPY OF A PICTURE FOR THE CHAT (the owner, 2026-11-08: "Fix those 3"; Claude Code shows the picture its Read
 * opened in the chat): a JPEG at most THUMB_SIDE on its longest side, as a data URL, or "" when it cannot be made small.
 */
export const THUMB_SIDE = 320, THUMB_MAX = 60_000;
/**
 * THE SMALL COPIES OF A PDF'S PAGES OR A NOTEBOOK'S CHARTS (the owner, 2026-11-08: "Do this pls": they did not show
 * under their step, as a picture read's does): at most STEP_THUMBS, the first ones, as the chat shows them.
 */
export const STEP_THUMBS = 4;
async function thumbsOf(pictures) {
  const out = [];
  for (const p of pictures.slice(0, STEP_THUMBS)) { const t = await thumbOf(Buffer.from(p.data, "base64"), p.type === "image/png" ? "png" : "jpeg"); if (t) out.push(t); }
  return out;
}
export async function thumbOf(buf, kind, o = {}) {
  kind = picKind(buf) || kind;
  let r = await magick([kind + ":-" + (kind === "gif" || kind === "tiff" ? "[0]" : ""), "-auto-orient", "-colorspace", "sRGB", "-thumbnail", THUMB_SIDE + "x" + THUMB_SIDE + ">", "-strip", "-background", "white", "-flatten", "-quality", "70", "jpeg:-"], { input: buf, timeoutMs: 20_000, max: THUMB_MAX }, o);
  // (No ImageMagick: a Mac's own sips. 2026-12-04.)
  if (r.code === -2) { const s = picSize(buf); r = await sips(buf, kind, !s || Math.max(s.w, s.h) > THUMB_SIDE ? ["-Z", String(THUMB_SIDE)] : [], "jpeg", { ...o, quality: 70, timeoutMs: 20_000 }); }
  const u = r.code === 0 && r.out.length ? "data:image/jpeg;base64," + r.out.toString("base64") : "";
  return u.length <= THUMB_MAX ? u : "";
}
async function fileSize(abs, rel, max) {
  const st = await stat(abs);
  if (st.isDirectory()) fail(folderError(abs));
  if (st.size > max) fail(rel + " is " + Math.round(st.size / 1048576) + " MB, too big for this tool");
  return st.size;
}

// THE 128 MB LIMIT ON A PICTURE, in Claude Code's words (word for word, its "Image over 128 MB" messages): a file over it is
// refused; a pipe or a device is read until more than 128 MB has arrived without its end, then refused.
export const picTooLarge = (path) => "File is too large to read as an image (the limit is 128MB): " + path + ". If it is an image, resize it or export a smaller copy, then read that.";
export const picPipeTooLarge = (path) => "Cannot read this as an image: " + path + " is a pipe or a device, not a regular file, and it sent more than 128MB without ending.";
export async function readCapped(abs, cap) {
  const fh = await openFile(abs, "r");
  try {
    const parts = []; let n = 0;
    for (;;) { const b = Buffer.alloc(1 << 20); const { bytesRead } = await fh.read(b, 0, b.length, null); if (!bytesRead) break; parts.push(b.subarray(0, bytesRead)); n += bytesRead; if (n > cap) return null; }
    return Buffer.concat(parts);
  } finally { await fh.close(); }
}
async function readPicture(abs, rel, kind, facts = false) {
  const st = await stat(abs);
  if (st.isDirectory()) fail(folderError(abs));
  if (st.isFile() && st.size > PIC_MAX_BYTES) fail(picTooLarge(rel));
  const buf = st.isFile() ? await readFile(abs) : await readCapped(abs, PIC_MAX_BYTES);
  if (!buf) fail(picPipeTooLarge(rel));
  const size = buf.length;
  if (!size) fail(rel + " is empty, so there is no picture to show");
  kind = picKind(buf) || kind; // (what it really is, whatever its name says)
  const p = await asPicture(buf, kind, PIC_ONE_MAX);
  if (p.why) fail(rel + " cannot be shown: " + p.why);
  // A BIG PICTURE IS SHOWN SMALLER, and Coder is told so (Claude Code's docs: "Claude may see a downscaled version of a
  // large screenshot. If Claude misses fine pixel-level detail in a large image, ask it to crop the region you care
  // about, such as with ImageMagick via Bash, and then read the crop"): its real size, how to map a place on it back to
  // the real picture (Claude Code's own note, tried side by side: "Multiply coordinates by 3.00 to map to original
  // image"), and how to crop.
  let real = picSize(buf);
  if (!real) {
    const id = await runProg("identify", ["-format", "%w %h\n", kind + ":-" + (kind === "gif" || kind === "tiff" ? "[0]" : "")], { input: buf, timeoutMs: 20_000, max: 4096 });
    const m = /^(\d+) (\d+)/.exec(String(id.out || ""));
    if (id.code === 0 && m) real = { w: Number(m[1]), h: Number(m[2]) };
  }
  const shown = p.w && p.h ? p.w + "×" + p.h : "";
  const smaller = real && p.w && p.h && Math.max(real.w, real.h) > Math.max(p.w, p.h);
  // (A picture too small for Grok was enlarged, picMinFit: its real size is said, and how it was shown.)
  const bigger = !smaller && real && p.w && p.h && (p.w > real.w || p.h > real.h);
  const thumb = await thumbOf(buf, kind);
  const text = withPics("Picture: " + rel + " (" + (smaller || bigger ? real.w + "×" + real.h : shown ? shown : "") + (smaller || bigger || shown ? ", " : "") + kind.toUpperCase() + ", " + kb(size) + "), shown to you as a picture after these results" +
    (smaller ? ", made smaller (" + shown + "; multiply coordinates by " + (Math.max(real.w, real.h) / Math.max(p.w, p.h)).toFixed(2) + " to map them to the real picture): for fine detail, crop the part you need with ImageMagick into the scratch folder (e.g. mkdir -p " + SCRATCH + " && convert " + shq(rel) + " -crop 800x600+0+0 " + SCRATCH + "/part.png) and read the crop."
      : bigger ? ", enlarged to " + shown + " because Grok takes no picture under " + PIC_MIN_SIDE + " pixels a side or " + PIC_MIN_PIXELS + " in all: each pixel became a block, with a white margin where a side was still short." : "."), [p], thumb ? { thumb } : {});
  return facts ? { text, facts: pictureFacts(p, size, real) } : text;
}
/**
 * A PICTURE READ'S RESULT OBJECT FOR THE POSTTOOLUSE HOOKS (Claude Code's Read output for an image, 2026-11-24): { type:
 * "image", file: { base64, type (image/jpeg, image/png, image/gif or image/webp), originalSize (bytes), dimensions } }, the
 * picture as Grok was given it; dimensions are the real size and the size shown, when known.
 */
export function pictureFacts(p, size, real) {
  const dims = { ...(real && real.w ? { originalWidth: real.w, originalHeight: real.h } : {}), ...(p && p.w ? { displayWidth: p.w, displayHeight: p.h } : {}) };
  return { type: "image", file: { base64: String((p && p.data) || ""), type: String((p && p.type) || "image/png"), originalSize: Number(size) || 0, ...(Object.keys(dims).length ? { dimensions: dims } : {}) } };
}
/** The most of a PDF a "pdf" result object carries as base64 (bigger, the "parts" form). */
export const PDF_FACTS_MAX = 4 * 1024 * 1024;
/**
 * A PDF READ'S RESULT OBJECT FOR THE POSTTOOLUSE HOOKS (Claude Code's Read output, 2026-11-24): a whole small PDF read without
 * pages is { type: "pdf", file: { filePath, base64, originalSize } }; with pages (or a big one), { type: "parts", file: {
 * filePath, originalSize, count, outputDir }, firstPage }: the page pictures, written to outputDir; as in Claude Code, the
 * pictures' bytes are not on the object.
 */
export function pdfFacts({ abs, bytes = null, size = 0, asked = false, count = 0, outputDir = "", firstPage = 1 }) {
  if (!asked && bytes && bytes.length <= PDF_FACTS_MAX) return { type: "pdf", file: { filePath: abs, base64: bytes.toString("base64"), originalSize: Number(size) || bytes.length } };
  return { type: "parts", file: { filePath: abs, originalSize: Number(size) || 0, count, outputDir }, firstPage };
}

/** "3", "2-7" (or "2–7") within 1..total: [from, to], or null. */
function pageRange(s, total) {
  const m = /^\s*(\d{1,5})\s*(?:[-–]\s*(\d{1,5})\s*)?$/.exec(String(s));
  if (!m) return null;
  const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
  return a >= 1 && b >= a && b <= total ? [a, b] : null;
}

/**
 * THE PAGES A PDF REALLY HAS (Claude Code 2.1.317: "Fixed a PDF's own metadata being able to make Read and @-mentions
 * under-count its pages"): poppler goes by the count the file states, so a PDF that says 3 pages but has 12 showed 3.
 * pypdf (on Coder's machine) counts the pages themselves; when the two differ, a copy with the true count is written
 * (as dev, in the read's own temporary folder) and read instead. Prints the true count, or nothing when it cannot tell.
 */
const PDF_PAGES_PY = [
  "import sys",
  "try:",
  "  import pypdf",
  "  r = pypdf.PdfReader(sys.argv[1])",
  "  if r.is_encrypted: sys.exit(0)",
  "  n = len(r.pages)",
  "  if n > 0 and n != int(sys.argv[2]):",
  "    w = pypdf.PdfWriter()",
  "    for p in r.pages: w.add_page(p)",
  "    with open(sys.argv[3], 'wb') as f: w.write(f)",
  "  print(n)",
  "except Exception:",
  "  pass",
].join("\n");

async function readPdf(abs, rel, pages, facts = false) {
  await fileSize(abs, rel, READ_MAX_BYTES);
  const info = await runProg("pdfinfo", [abs]);
  // (No poppler, 2026-12-04: the PDF is read all the same, by the PDF reader that comes with Coder: readPdfPlain.)
  if (info.code === -2) return readPdfPlain(abs, rel, pages, facts);
  if (/incorrect password|encrypted/i.test(info.err || "")) fail(rel + " is password protected; it cannot be read without its password");
  let total = info.code === 0 ? Number((/^Pages:\s+(\d+)/m.exec(info.out.toString("utf8")) || [])[1]) || 0 : 0;
  const dir = await mkdtemp(join(tmpdir(), "coder-pdf-"));
  try {
    // A page count that is wrong (too low: pages hidden; too high: poppler gives up) is mended from the pages themselves.
    let src = abs, stated = 0;
    const fixed = join(dir, "true.pdf");
    const c = await runProg("python3", ["-I", "-c", PDF_PAGES_PY, abs, String(total), fixed], { timeoutMs: 30_000, max: 1024 });
    const real = Number(String(c.out || "").trim());
    if (Number.isInteger(real) && real > 0 && real !== total && (await stat(fixed).then((x) => x.size > 0, () => false))) { stated = total; total = real; src = fixed; }
    if (!total) fail(rel + " is not a valid PDF; it could not be opened" + (info.err ? " (" + info.err + ")" : "") + ". If it should be one, try its text with bash (pdftotext)");
    const says = src === abs ? "" : stated ? " (the file says " + stated + ", but it has " + total + ")" : " (its page count was broken: read from a mended copy)";
    const asked = String(pages == null ? "" : pages).trim();
    if (!asked && total > PDF_PAGES_FREE) fail(rel + " has " + total + " pages" + says + ": give pages, e.g. \"1-5\" (at most " + PDF_PAGES_MAX + " at a time)");
    const range = asked ? pageRange(asked, total) : [1, total];
    if (!range) fail("pages must be one page or a range like \"1-5\", within the PDF's " + total + " page" + (total === 1 ? "" : "s"));
    if (range[1] - range[0] + 1 > PDF_PAGES_MAX) fail("at most " + PDF_PAGES_MAX + " pages at a time: ask for fewer (e.g. \"" + range[0] + "-" + (range[0] + PDF_PAGES_MAX - 1) + "\")");
    const t = await runProg("pdftotext", ["-f", String(range[0]), "-l", String(range[1]), "-layout", "-enc", "UTF-8", src, "-"]);
    if (t.code !== 0) fail(rel + "'s text could not be read" + (t.err ? " (" + t.err + ")" : ""));
    const texts = t.out.toString("utf8").split("\f");
    const parts = [rel + ": PDF, " + total + " page" + (total === 1 ? "" : "s") + says + (asked ? ", pages " + range[0] + "-" + range[1] : "") + "; each page is also shown to you as a picture after these results, in order"];
    const pictures = []; let budget = PICS_BUDGET;
    for (let n = range[0]; n <= range[1]; n++) {
      const text = String(texts[n - range[0]] || "").replace(/[ \t]+$/gm, "").trim();
      // EVERY PAGE AS A PICTURE TOO (the owner, 2026-11-08: "Yes fix that too"), like Claude Code's Read, whose page
      // reads "render pages with pdftoppm": a chart or a layout on a page with text is seen as well, and its text is
      // kept. The pages share the read's room for pictures fairly, so all of them fit (smaller when there are many).
      const share = Math.min(PIC_ONE_MAX, Math.floor(budget / (range[1] - n + 1)));
      const r = await runProg("pdftoppm", ["-f", String(n), "-l", String(n), "-scale-to", "1400", "-png", "-singlefile", src, join(dir, "p")]);
      const p = r.code === 0 ? await asPicture(await readFile(join(dir, "p.png")).catch(() => Buffer.alloc(0)), "png", share) : { why: "it could not be drawn" };
      if (p.why) { parts.push("--- Page " + n + " (not shown as a picture: " + p.why + (text ? "" : "; no text") + ") ---" + (text ? "\n" + text : "")); continue; }
      pictures.push(p); budget -= p.data.length;
      parts.push("--- Page " + n + " (picture " + pictures.length + (text ? "" : "; no text") + ") ---" + (text ? "\n" + text : ""));
    }
    let text = parts.join("\n\n");
    if (text.length > READ_TEXT_MAX) text = text.slice(0, READ_TEXT_MAX) + "\n[cut: the rest of these pages did not fit; read fewer pages at a time]";
    const thumbs = await thumbsOf(pictures);
    const answer = withPics(text, pictures, thumbs.length ? { thumbs } : {});
    if (!facts) return answer;
    const size = (await stat(abs)).size;
    if (!asked && size <= PDF_FACTS_MAX) return { text: answer, facts: pdfFacts({ abs, bytes: await readFile(abs), size }) };
    // (The page pictures kept in the scratch folder, as Claude Code's parts form keeps its extracted pages in outputDir.)
    let outputDir = "";
    try { outputDir = join(SCRATCH, "read-pages-" + randomBytes(4).toString("hex")); await mkdir(outputDir, { recursive: true }); for (const [k, p] of pictures.entries()) await writeFile(join(outputDir, "page-" + (range[0] + k) + "." + (p.type === "image/jpeg" ? "jpg" : "png")), Buffer.from(p.data, "base64")); } catch { outputDir = ""; }
    return { text: answer, facts: pdfFacts({ abs, size, asked: true, count: pictures.length, outputDir, firstPage: range[0] }) };
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

/**
 * PAGE 1 OF A PDF AS A MAC DRAWS IT (2026-12-04): macOS's own `sips` turns a PDF into a picture, its FIRST page only (no
 * system program draws a later page without something installed), so this is tried for page 1 alone. NOT TRIED ON A REAL
 * MAC (Coder's tests run on Linux; they give it a stand-in sips): null whenever sips gives nothing, and the read goes on.
 */
export async function pdfFirstPageMac(abs, budget = PIC_ONE_MAX, o = {}) {
  if ((o.platform || process.platform) !== "darwin") return null;
  const r = await sips(await readFile(abs), "pdf", ["-Z", "1400"], "png", o);
  if (r.code !== 0 || !r.out.length || !picSize(r.out)) return null;
  const p = await asPicture(r.out, "png", budget, o);
  return p.why ? null : p;
}
/**
 * A PDF READ WITH NOTHING INSTALLED (2026-12-04; owner: "what about this?"). The reference app "reads short .pdf files
 * whole" without poppler; Coder's read needed poppler for every PDF. Without poppler now: each page's text, from the PDF
 * reader that comes with Coder (coder-pdf.mjs: pdf.js, in a process of its own), under the same rules (`pages` past
 * PDF_PAGES_FREE pages, at most PDF_PAGES_MAX at a time, the same size limit). Pages cannot be DRAWN without poppler, so a
 * page with little or no text (a scan, a drawing) is named, with how to get poppler; where such a page holds a stored
 * picture (a scan is one), that picture is shown, and on a Mac page 1 is tried with the system's own sips.
 */
async function readPdfPlain(abs, rel, pages, facts = false) {
  const { pdfPages, PDF_LITTLE_TEXT } = await import("./coder-pdf.mjs");
  const asked = String(pages == null ? "" : pages).trim();
  const m = /^\s*(\d{1,5})\s*(?:[-–]\s*(\d{1,5})\s*)?$/.exec(asked);
  const count = m ? Math.max(1, Math.min(PDF_PAGES_MAX, Number(m[2] || m[1]) - Number(m[1]) + 1)) : PDF_PAGES_FREE;
  const share = Math.min(PIC_ONE_MAX, Math.floor(PICS_BUDGET / count));
  const dir = await mkdtemp(join(tmpdir(), "coder-pdf-"));
  try {
    const got = await pdfPages({ file: abs, first: m ? Number(m[1]) : 0, last: m ? Number(m[2] || m[1]) : 0, asked: !!asked, free: PDF_PAGES_FREE, max: PDF_PAGES_MAX, dir, cap: Math.floor((share * 3) / 4) });
    if (!got.ok) {
      if (got.why === "password") fail(rel + " is password protected; it cannot be read without its password");
      if (got.why === "invalid") fail(rel + " is not a valid PDF; it could not be opened" + (got.detail ? " (" + got.detail + ")" : ""));
      if (got.why === "slow") fail(rel + " took too long to read; read fewer pages at a time (pages, e.g. \"1-5\")");
      fail(rel + " could not be read" + (got.detail ? " (" + got.detail + ")" : ""));
    }
    const total = got.total;
    if (!total) fail(rel + " is not a valid PDF; it has no pages");
    if (!asked && total > PDF_PAGES_FREE) fail(rel + " has " + total + " pages: give pages, e.g. \"1-5\" (at most " + PDF_PAGES_MAX + " at a time)");
    const range = asked ? pageRange(asked, total) : [1, total];
    if (!range) fail("pages must be one page or a range like \"1-5\", within the PDF's " + total + " page" + (total === 1 ? "" : "s"));
    if (range[1] - range[0] + 1 > PDF_PAGES_MAX || !got.pages) fail("at most " + PDF_PAGES_MAX + " pages at a time: ask for fewer (e.g. \"" + range[0] + "-" + (range[0] + PDF_PAGES_MAX - 1) + "\")");
    const pictures = [], body = [], thin = [];
    const letters = (t) => (String(t).match(/[\p{L}\p{N}]/gu) || []).length;
    for (const pg of got.pages) {
      const text = String(pg.text || "");
      if (pg.error) { body.push("--- Page " + pg.n + " (it could not be read: " + pg.error + ") ---"); continue; }
      const little = letters(text) < PDF_LITTLE_TEXT, note = text ? "little text" : "no text";
      if (little) thin.push(pg.n);
      let pic = null, how = "";
      if (pg.pic) {
        const png = await readFile(join(dir, pg.pic)).catch(() => null), s = png && picSize(png);
        if (s && !picMinFit(s.w, s.h) && Math.ceil(png.length / 3) * 4 <= share) { pic = { type: "image/png", data: png.toString("base64"), ...s, bytes: png.length }; how = "the picture stored on this page" + (pg.rotate ? ", which the page turns " + pg.rotate + "°" : ""); }
      }
      if (!pic && pg.n === 1) { pic = await pdfFirstPageMac(abs, share); if (pic) how = "the page as this Mac draws it"; }
      if (pic) pictures.push(pic);
      const says = [pic ? "picture " + pictures.length + ": " + how : "", little ? note + (pic ? "" : "; not shown as a picture") : ""].filter(Boolean).join("; ");
      body.push("--- Page " + pg.n + (says ? " (" + says + ")" : "") + " ---" + (text ? "\n" + text : ""));
    }
    const head = rel + ": PDF, " + total + " page" + (total === 1 ? "" : "s") + (asked ? ", pages " + range[0] + "-" + range[1] : "") + "; read as text: this computer has no poppler to draw the pages as pictures (" + installHint("poppler") + " to see every page)" +
      (thin.length ? ". Little or no text, so likely scanned or drawn: page" + (thin.length === 1 ? " " : "s ") + thin.join(", ") : "") +
      (pictures.length ? ". The picture" + (pictures.length === 1 ? "" : "s") + " named below " + (pictures.length === 1 ? "is" : "are") + " shown to you after these results, in order" : "");
    let text = [head, ...body].join("\n\n");
    if (text.length > READ_TEXT_MAX) text = text.slice(0, READ_TEXT_MAX) + "\n[cut: the rest of these pages did not fit; read fewer pages at a time]";
    const thumbs = await thumbsOf(pictures);
    const answer = withPics(text, pictures, thumbs.length ? { thumbs } : {});
    if (!facts) return answer;
    const size = (await stat(abs)).size;
    if (!asked && size <= PDF_FACTS_MAX) return { text: answer, facts: pdfFacts({ abs, bytes: await readFile(abs), size }) };
    return { text: answer, facts: pdfFacts({ abs, size, asked: true, count: pictures.length, outputDir: "", firstPage: range[0] }) };
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

/** A JUPYTER NOTEBOOK as its cells with their outputs (pictures in them shown); null when it is not one. */
async function readNotebook(raw, rel, offset, limit) {
  let nb = null;
  // (Behind a byte-order mark too, as notebook_edit takes one: its JSON was shown in place of its cells. 2026-12-22.)
  try { nb = JSON.parse(raw.replace(/^\ufeff/, "")); } catch { return null; }
  if (!nb || !Array.isArray(nb.cells)) return null;
  const str = (x) => (Array.isArray(x) ? x.join("") : x == null ? "" : String(x));
  const plain = (x) => str(x).replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
  const parts = [rel + ": Jupyter notebook, " + nb.cells.length + " cell" + (nb.cells.length === 1 ? "" : "s")];
  const pictures = []; let budget = PICS_BUDGET;
  // SOME CELLS OF ONE TOO BIG FOR A READ (2026-12-22; Claude Code 2.1.355's Read, tried side by side: "To read some of them, set
  // offset to the first cell you want, counting from 1, and limit to how many cells"): one that fits is given whole, whatever
  // offset and limit say. Coder had only named jq, which most computers do not have.
  const total = nb.cells.length, asked = (offset !== undefined && offset !== null && offset !== "") || Number(limit) > 0;
  const from = Math.max(1, Math.floor(Number(offset) || 1)), to = Number(limit) > 0 ? Math.min(total, from - 1 + Math.floor(Number(limit))) : total;
  const tooBig = !cellsFit(nb.cells);
  const how = total === 1 ? "It has only that one cell: read parts of it with a command or a short script." : "It has " + total + " cells. To read some of them, set offset to the first cell you want, counting from 1, and limit to how many cells.";
  const over = (n) => rel + "'s cells come to " + kb(n) + ", more than one read takes. " + how;
  if (tooBig && (!asked || from > total)) fail(over(cellsSize(nb.cells)));
  const some = tooBig ? [from - 1, to] : [0, total];
  for (const [i, c] of nb.cells.entries()) {
    if (i < some[0] || i >= some[1]) continue;
    if (!c || typeof c !== "object") continue;
    parts.push("--- Cell " + (i + 1) + " (" + String(c.cell_type || "code") + (Number.isInteger(c.execution_count) ? ", run " + c.execution_count : "") + ", id " + (typeof c.id === "string" && c.id ? c.id.slice(0, 40) : "cell-" + i) + ") ---\n" + str(c.source));
    for (const o of Array.isArray(c.outputs) ? c.outputs : []) {
      if (!o || typeof o !== "object") continue;
      // (A stream's text wherever the notebook keeps it: `text`, or a `data` text/plain; nbformat 3's `stream` for its name.
      // A stream with no text is left out. Live test of the parameters tab, 2026-11-24: "[stdout]" showed with no text.)
      if (o.output_type === "stream") {
        const said = plain(o.text != null ? o.text : o.data && typeof o.data === "object" ? o.data["text/plain"] : "");
        if (said !== "") parts.push("[" + String(o.name || o.stream || "stdout") + "]\n" + said);
        continue;
      }
      if (o.output_type === "error") { parts.push("[error] " + String(o.ename || "") + ": " + String(o.evalue || "") + "\n" + plain(Array.isArray(o.traceback) ? o.traceback.join("\n") : o.traceback)); continue; }
      const d = o.data && typeof o.data === "object" ? o.data : {};
      const img = d["image/png"] ? ["png", d["image/png"]] : d["image/jpeg"] ? ["jpeg", d["image/jpeg"]] : null;
      if (img) {
        const p = budget > 0 ? await asPicture(Buffer.from(str(img[1]).replace(/\s+/g, ""), "base64"), img[0], Math.min(PIC_ONE_MAX, budget)) : { why: "too many pictures for one read" };
        if (p.why) parts.push("[picture output, not shown: " + p.why + "]");
        else { pictures.push(p); budget -= p.data.length; parts.push("[picture output: shown to you as picture " + pictures.length + " after these results]"); }
        continue;
      }
      if (d["text/plain"] != null) parts.push("[output]\n" + plain(d["text/plain"]));
      else if (d["text/html"] != null) parts.push("[html output]\n" + str(d["text/html"]).slice(0, 2000));
      else parts.push("[output of a kind that is not shown: " + String(Object.keys(d)[0] || o.output_type || "no type").slice(0, 80) + "]");
    }
  }
  const text = parts.join("\n\n");
  if (Buffer.byteLength(text) > NOTEBOOK_CELLS_MAX || text.length > READ_CHARS) fail(tooBig ? "cells " + from + " to " + to + " of " + rel + " are too large together: ask for fewer (limit)" + (from === to ? ", or read that cell with a command or a short script" : "") + ". " + how : over(Buffer.byteLength(text)));
  const thumbs = await thumbsOf(pictures);
  const given = withPics(text + (tooBig ? "\n\n[These are cells " + from + " to " + to + " of " + total + ".]" : ""), pictures, thumbs.length ? { thumbs } : {});
  return tooBig ? { text: given, part: true } : given;
}
/** About how much a notebook's cells come to as read shows them (their text; pictures are given apart). */
const cellsSize = (cells) => cells.reduce((n, c) => { const len = (x) => (typeof x === "string" ? Buffer.byteLength(x) : Array.isArray(x) ? x.reduce((a, y) => a + len(y), 0) : x && typeof x === "object" ? Object.entries(x).reduce((a, [k, y]) => a + (/^image\//.test(k) ? 0 : /^text\/html$/.test(k) ? Math.min(2000, len(y)) : len(y)), 0) : 0); return n + (c && typeof c === "object" ? 40 + len(c.source) + len(c.outputs) : 0); }, 0);
const cellsFit = (cells) => { const n = cellsSize(cells); return n <= NOTEBOOK_CELLS_MAX && n <= READ_CHARS; };

/**
 * FILES READ REFUSES BY THEIR KIND: Claude Code 2.1.325's own list, word for word from its raw program, in its order (round 4;
 * the owner, 2026-11-14: "yes pls do both"; its docs: "Read refuses a file whose extension it treats as binary, such as
 * .xlsx, .parquet, .heic, or .zip"), with its words for the refusal (BINARY_REFUSED). Coder's own list, each kind with a way
 * to read it, is gone. Pictures read shows (PIC_KINDS, Claude Code's: .bmp, .tif and .tiff refused since round 6) and PDFs
 * are read, as there. Any other file is read; one that is not text (a NUL byte in its start, UTF-16BE, not UTF-8) with
 * Claude Code's note after its lines (notTextNote).
 */
export const BINARY_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp", ".tiff", ".tif", ".heic", ".heif", ".avif", ".mp4", ".mov", ".avi", ".mkv", ".webm", ".wmv", ".flv", ".m4v", ".mpeg", ".mpg", ".mp3", ".wav", ".ogg", ".flac", ".aac", ".m4a", ".wma", ".aiff", ".opus", ".zip", ".tar", ".gz", ".bz2", ".7z", ".rar", ".xz", ".z", ".tgz", ".iso", ".zst", ".lz4", ".whl", ".exe", ".dll", ".so", ".dylib", ".bin", ".o", ".a", ".obj", ".lib", ".app", ".msi", ".deb", ".rpm", ".dmg", ".apk", ".pdf", ".doc", ".docx", ".docm", ".dotx", ".dotm", ".xls", ".xlsx", ".xlsm", ".xlsb", ".xltx", ".xltm", ".ppt", ".pptx", ".pptm", ".ppsx", ".ppsm", ".potx", ".potm", ".odt", ".ods", ".odp", ".numbers", ".epub", ".ttf", ".otf", ".woff", ".woff2", ".eot", ".pyc", ".pyo", ".class", ".jar", ".war", ".ear", ".node", ".wasm", ".rlib", ".sqlite", ".sqlite3", ".db", ".mdb", ".idx", ".parquet", ".feather", ".npy", ".npz", ".pickle", ".psd", ".ai", ".eps", ".sketch", ".fig", ".xd", ".blend", ".3ds", ".max", ".swf", ".fla", ".lockb", ".dat", ".data"]);
/** A path with one of them, by Claude Code's own rule: what follows its last dot, in lower case. */
export const binaryExt = (p) => { const s = String(p || ""); return BINARY_EXTS.has(s.slice(s.lastIndexOf(".")).toLowerCase()); };
/**
 * Claude Code's words for it, the extension as its path ends ("This tool cannot read binary files. The file appears to be a
 * binary .zip file. …"); its "Use a skill for this file type if one is available, or a shell command …" without the skill
 * part (a repository's skills, coder-skills.mjs, are its own and rarely read files).
 */
export const BINARY_REFUSED = (ext) => "This tool cannot read binary files. The file appears to be a binary " + ext + " file. Use a shell command or script that can read the format.";
/** A path in single quotes, for a command shown to Coder. */
const shq = (p) => "'" + String(p).replace(/'/g, "'\\''") + "'";

/**
 * READ'S `pages`, AS CLAUDE CODE 2.1.325'S READ CHECKS IT BEFORE ITS HOOKS (its validateInput, word for word from its raw
 * program; round 6, the owner, 2026-11-14: "do what claude code does"): one page ("3") or one range ("1-5", or "3-" to the
 * end), from page 1, at most PDF_PAGES_MAX pages; anything else refused in its words. → the refusal, or "". (An empty one is
 * taken as none, as Coder took it before: Grok fills an optional input it has no value for with "".)
 */
export function pagesProblem(pages) {
  if (pages === undefined || pages === null) return "";
  if (typeof pages !== "string" && typeof pages !== "number") return "Invalid pages parameter: \"" + asText(pages).slice(0, 40) + "\". Use formats like \"1-5\", \"3\", or \"10-20\". Pages are 1-indexed.";
  const e = String(pages);
  if (!e.trim()) return "";
  const m = /^(\d{1,9})(?:\s*(-)\s*(\d{1,9})?)?$/.exec(e.trim());
  const first = m ? Number(m[1]) : 0, last = !m ? 0 : m[3] ? Number(m[3]) : m[2] ? Infinity : first;
  if (!m || first < 1 || last < first) return "Invalid pages parameter: \"" + e + "\". Give one page (\"3\") or one range (\"1-5\"), not a list. To read several pages or ranges, read each one separately. Pages are 1-indexed.";
  if ((last === Infinity ? PDF_PAGES_MAX + 1 : last - first + 1) > PDF_PAGES_MAX) return "Page range \"" + e + "\" exceeds maximum of " + PDF_PAGES_MAX + " pages per request. Please use a smaller range.";
  return "";
}
/** Edit's size limit, in Claude Code 2.1.325's words for it ("File is too large to edit (…). Maximum editable file size is 1GB."), with Coder's limit. */
export const editTooBig = (size) => "File is too large to edit (" + ccSize(size) + "). Maximum editable file size is " + ccSize(EDIT_MAX_BYTES) + ".";
/** A size as Claude Code writes one in those words: "N bytes", "1.5KB", "300MB", "1GB". */
export function ccSize(n) {
  const k = n / 1024;
  if (k < 1) return n + " bytes";
  if (k < 1024) return k.toFixed(1).replace(/\.0$/, "") + "KB";
  const m = k / 1024;
  if (m < 1024) return m.toFixed(1).replace(/\.0$/, "") + "MB";
  return (m / 1024).toFixed(1).replace(/\.0$/, "") + "GB";
}
/** Edit's words for a missing file (Claude Code's Read and Edit, tried: "File does not exist. Note: your current working directory is …."). */
const editMissing = () => "File does not exist. Note: your current working directory is " + BASE + ".";
/**
 * EDIT'S "DID YOU MEAN …?" FOR A FILE THAT IS NOT THERE (round 6's follow-up; Claude Code 2.1.325's Edit, its RAe and wYe): the
 * same path under the folder Grok's commands are in, when the one given is under that folder's parent but not under it (a
 * project folder left out), if that file is there, in full; else a file beside it with the same name and another extension
 * (or none), by its name. → " Did you mean …?", or "".
 */
const SIMILAR_EXT = /^(\.[\p{L}\p{N}_+~#-]{1,32})?$/u;
async function didYouMean(abs) {
  const cwd = BASE, parent = dirname(cwd);
  let c = abs;
  try { c = join(await realpath(dirname(abs)), basename(abs)); } catch { /* as given */ }
  const under = parent.endsWith(sep) ? parent : parent + sep;
  if (c.startsWith(under) && !c.startsWith(cwd + sep) && c !== cwd) {
    const b = join(cwd, relative(parent, c));
    try { await stat(b); return " Did you mean " + b + "?"; } catch { /* not there */ }
  }
  try {
    const dir = dirname(abs), stem = basename(abs, extname(abs));
    for (const d of await readdir(dir, { withFileTypes: true })) {
      const ext = extname(d.name);
      if (SIMILAR_EXT.test(ext.normalize("NFC")) && basename(d.name, ext) === stem && join(dir, d.name) !== abs) return " Did you mean " + d.name + "?";
    }
  } catch { /* no folder */ }
  return "";
}
/** Write's and edit's words for a pipe, a device or a socket (Claude Code 2.1.325's, each tool's sentence after them). */
export const NOT_REGULAR = "exists but is not a regular file (a device, FIFO or socket).";
/** Edit's read-first rule, Claude Code 2.1.325's words. */
export const EDIT_NOT_READ = "File has not been read yet. Read it first before writing to it.";
/** A Claude Code settings file of a repository's (.claude/settings.json, .claude/settings.local.json), by its full path. */
// (On Windows too, whose paths have backslashes: such an edit was not checked there. 2026-12-22.)
export const settingsFile = (p) => /(^|\/)\.coder\/settings(\.local)?\.json$/.test(String(p || "").replace(/\\/g, "/"));
/**
 * A CLAUDE CODE SETTINGS FILE AFTER AN EDIT (round 6's follow-up; Claude Code 2.1.325's Edit, its EMo and ssi): an edit that
 * leaves one invalid, when it was valid before, is refused in its words, the problems listed as it lists them ("Invalid JSON:
 * …"; "Settings validation failed:" then "- <key>: <problem>" lines) and the schema checked after them. Claude Code checks
 * its whole settings schema; Coder checks what it can be sure Claude Code refuses: JSON, an object, and the types of the
 * keys Coder reads (SETTINGS_SCHEMA). → the problems, or "".
 */
const SETTING_MODES = ["acceptEdits", "auto", "bypassPermissions", "default", "dontAsk", "plan"];
export const SETTINGS_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    permissions: { type: "object", properties: { allow: { type: "array", items: { type: "string" } }, deny: { type: "array", items: { type: "string" } }, ask: { type: "array", items: { type: "string" } }, defaultMode: { enum: [...SETTING_MODES, "manual"] }, disableBypassPermissionsMode: { enum: ["disable"] }, disableAutoMode: { enum: ["disable"] }, blockReadsOutsideWorkingDirectories: { type: "boolean" }, blockWritesOutsideWorkingDirectories: { type: "boolean" }, denyInsteadOfPrompting: { type: "boolean" }, additionalDirectories: { type: "array", items: { type: "string" } } } },
    env: { type: "object" },
    disableSkillShellExecution: { type: "boolean" },
    hooks: { type: "object" },
    disableAllHooks: { type: "boolean" },
    disableAutoMode: { enum: ["disable"] },
    plansDirectory: { type: "string" },
    respondToBashCommands: { type: "boolean" },
    defaultShell: { enum: ["bash", "powershell"] },
  },
}, null, 2);
const typeName = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
export function settingsProblem(text) {
  let j;
  try { j = JSON.parse(String(text)); } catch (e) { return "Invalid JSON: " + (e instanceof Error ? e.message : "Unknown parsing error"); }
  const out = [];
  const want = (path, v, type) => { if (v !== undefined && typeName(v) !== type) out.push("- " + path + ": Expected " + type + ", but received " + typeName(v)); };
  // (A mode's "manual" is taken for "default", as Claude Code takes it, and not listed.)
  const oneOf = (path, v, list) => { if (v !== undefined && !list.includes(v) && !(list === SETTING_MODES && v === "manual")) out.push("- " + path + ": Invalid value. Expected one of: " + list.map((x) => '"' + x + '"').join(", ")); };
  const strings = (path, v) => { want(path, v, "array"); if (Array.isArray(v)) v.forEach((x, i) => want(path + "." + i, x, "string")); };
  if (typeName(j) !== "object") return "Settings validation failed:\n" + (j === null ? "- : Invalid or malformed JSON" : "- : Expected object, but received " + typeName(j));
  want("permissions", j.permissions, "object");
  const p = typeName(j.permissions) === "object" ? j.permissions : {};
  for (const k of ["allow", "deny", "ask", "additionalDirectories"]) strings("permissions." + k, p[k]);
  oneOf("permissions.defaultMode", p.defaultMode, SETTING_MODES);
  oneOf("permissions.disableBypassPermissionsMode", p.disableBypassPermissionsMode, ["disable"]);
  oneOf("permissions.disableAutoMode", p.disableAutoMode, ["disable"]);
  for (const k of ["blockReadsOutsideWorkingDirectories", "blockWritesOutsideWorkingDirectories", "denyInsteadOfPrompting"]) want("permissions." + k, p[k], "boolean");
  want("env", j.env, "object");
  want("hooks", j.hooks, "object");
  for (const k of ["disableAllHooks", "respondToBashCommands"]) want(k, j[k], "boolean");
  want("plansDirectory", j.plansDirectory, "string");
  oneOf("disableAutoMode", j.disableAutoMode, ["disable"]);
  oneOf("defaultShell", j.defaultShell, ["bash", "powershell"]);
  return out.length ? "Settings validation failed:\n" + out.join("\n") : "";
}
/** Claude Code 2.1.325's words for it. */
export const SETTINGS_INVALID = (problems) => "settings.json validation failed after edit:\n" + problems + "\n\nFull schema:\n" + SETTINGS_SCHEMA + "\nIMPORTANT: Do not update the env unless explicitly instructed to do so.";

/**
 * THE FILE TOOLS' OWN CHECKS BEFORE THEIR HOOKS (round 6; the owner, 2026-11-14: "do what claude code does"). Claude Code
 * 2.1.325 checks a call's input (its schema), then the tool's own validateInput, and only then runs the call's PreToolUse
 * hooks and its permission check ("Validation rejections are returned as tool_use_error results and happen before hooks run,
 * so they fire neither PreToolUse nor PostToolUseFailure"): a refused call shows no card and runs no hook. Coder made these
 * checks when the tool ran, after its hooks and its card. Now, in the order of Claude Code's Read, Write and Edit (read from
 * its raw program), the checks Coder has:
 * - read: the path given; no null byte in it, not too long, not ending in white space once resolved (pathProblem); a `pages`
 *   it takes; (the owner's Read deny rule: the agent's denyFirst, round 5); not a kind it refuses as binary (.bmp, .tif and
 *   .tiff among them);
 * - write: its inputs (writeInputs), the path and the content given; the path's checks (pathProblem); (the deny rules); then, on the machine
 *   (writeFirst): a folder, a file given only from its start, one read only in part or a notebook never read, one changed
 *   since it was read;
 * - edit: the path and both strings given; the path's checks; "No changes to make: …" (before the deny rules, as there); (the deny
 *   rules); then, on the machine (editFirst): too big, a folder, missing, "Cannot create new file - file already exists.", a
 *   notebook, changed since it was read where the edit no longer applies, not text, the string not found, more than one match.
 * Each in the words its run gave it (Claude Code's, where Coder had copied them; the size limit's and the pages' now too).
 * What Claude Code checks after its hooks stays after them: a path outside the project or in .git (its permission check), a
 * pipe or a device read or written (its call), a link written (its call), a write's file that is not text (its call).
 * `when`: "before" the owner's deny rules, or "after" them. → the refusal (as the tool's own failure, without "error: "), or "".
 */
export function fileInputProblem(name, args, when = "before", { memFile = process.env.CODER_MEMORY_FILE } = {}) {
  const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  const path = typeof a.path === "string" ? a.path : typeof a.file_path === "string" ? a.file_path : undefined;
  if (when === "after") {
    if (name !== "read" || typeof path !== "string" || !path.trim() || path.includes("\0")) return "";
    // (Its kind from the path as the tool opens it, trimmed, ~ the home folder: toolPath, as Claude Code's Read takes it.)
    const q = toolPath(path), ext = extname(q).toLowerCase();
    if (binaryExt(q) && !PIC_KINDS[ext] && ext !== ".pdf") return BINARY_REFUSED(ext);
    // (Then a device or a process's file, round 6's follow-up: deviceFile.)
    return deviceFile(q) ? DEVICE_REFUSED(path) : "";
  }
  { const bad = rweSchemaProblem(name, a); if (bad) return bad; }
  if (name === "write") {
    let w;
    try { w = writeInputs(a); } catch (e) { if (e instanceof ToolError) return e.message; throw e; }
    if (typeof w.path !== "string" || !w.path.trim()) return "give a path";
    if (typeof w.content !== "string") return "give the file's content";
    return pathProblem("write", w.path) || memoryProblem(w.path, w.content, memFile);
  }
  // (Claude Code's NotebookEdit: its inputs, its path's checks, a notebook's name, a cell type to insert. Batch 5.)
  if (name === "notebook_edit") return notebookInputProblem(a);
  if (name !== "read" && name !== "edit") return "";
  // TWO DIFFERENT PATHS (audit L-machine-22): refused, as write does, so a hook is never shown one file while the tool uses another.
  if (typeof a.path === "string" && typeof a.file_path === "string" && a.path !== a.file_path) return name + " failed due to the following issue: An unexpected parameter `file_path` was provided";
  if (typeof path !== "string" || !path.trim()) return "give a path";
  if (name === "edit") {
    const old_string = typeof a.old_string === "string" ? a.old_string : a.old_str, new_string = typeof a.new_string === "string" ? a.new_string : a.new_str;
    if (typeof old_string !== "string") return "give old_string: the exact text to replace";
    if (typeof new_string !== "string") return "give new_string";
    return pathProblem("edit", path) || memoryProblem(path, new_string, memFile) || (old_string === new_string ? EDIT_SAME : "");
  }
  return pathProblem("read", path) || pagesProblem(a.pages);
}
/**
 * READ'S, WRITE'S AND EDIT'S INPUTS, CHECKED AS CLAUDE CODE'S STRICT SCHEMAS DO (2026-12-22, the full pass of these three; 2.1.355
 * tried side by side): "InputValidationError: Read failed due to the following issue: …" for one that is missing, of the wrong
 * type, or not the tool's, as Grep's, Glob's and NotebookEdit's are. Before, offset "abc" or 1.5 read the whole file, replace_all
 * "maybe" replaced once, a number for old_string was "missing", and an input that does not exist was dropped without a word.
 * Taken all the same: Coder's other names for an input; a number or a yes/no written as text; an optional input given as "" or
 * null, as Grok fills one it has no value for; a stray `description` on read and write. → the refusal, or "".
 */
const RWE_INPUTS = {
  read: { title: "Read", required: ["path"], props: { path: { type: "string" }, offset: { type: "integer" }, limit: { type: "integer" }, allow_large: { type: "boolean" } }, names: { file_path: "path" }, drop: ["pages", "description", "facts", "max_chars", "read_chars"] },
  write: { title: "Write", required: ["path", "content"], props: { path: { type: "string" }, content: { type: "string" } }, names: { file_path: "path", file_text: "content", file_content: "content" }, drop: ["description", "facts", "show_change", "check"] },
  edit: { title: "Edit", required: ["path", "old_string", "new_string"], props: { path: { type: "string" }, old_string: { type: "string" }, new_string: { type: "string" }, replace_all: { type: "boolean" } }, names: { file_path: "path", old_str: "old_string", new_str: "new_string" }, drop: ["facts", "show_change", "check"] },
};
export function rweSchemaProblem(name, args) {
  const t = RWE_INPUTS[name], a = args && typeof args === "object" && !Array.isArray(args) ? args : {}, x = {};
  if (!t) return "";
  for (const [k, v] of Object.entries(a)) {
    if (t.drop.includes(k)) continue;
    const to = Object.hasOwn(t.names, k) ? t.names[k] : k;
    if (to !== k && Object.hasOwn(a, to) && a[to] !== undefined) continue; // (both names given: writeInputs' and fileInputProblem's own check)
    const type = t.props[to] ? t.props[to].type : "";
    if (type && !t.required.includes(to) && (v === null || v === undefined || (typeof v === "string" && !v.trim()))) continue;
    x[to] = type === "integer" && typeof v === "string" && /^\s*[-+]?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : type === "boolean" && typeof v === "string" && /^\s*(true|false)\s*$/i.test(v) ? /true/i.test(v) : v;
  }
  const issues = zodIssues(fromJsonSchema({ type: "object", properties: t.props, required: t.required, additionalProperties: false }), x);
  return issues.length ? "InputValidationError: " + failedText(t.title, issues) : "";
}
/**
 * WHAT IS WRITTEN TO CODER'S MEMORY FILE, CHECKED FOR SECRETS (round 6's follow-up; coder-secretscan.mjs): Claude Code 2.1.325's
 * Write and Edit refuse to put a potential secret in a memory file (its Lyt: Write's content, Edit's new_string), after their
 * path's own checks and before their deny rules. Only Coder's memory file (`memFile`: the tools script's CODER_MEMORY_FILE, or
 * the one Coder's loop names). → its words, or "".
 */
export function memoryProblem(path, text, memFile) {
  if (typeof memFile !== "string" || !memFile || !isAbsolute(memFile) || typeof text !== "string") return "";
  if (!isMemoryPath(toolPath(path), memFile)) return "";
  const found = secretsIn(text);
  return found.length ? memorySecretsRefused(found) : "";
}
/**
 * A DEVICE OR A PROCESS'S FILE (round 6's follow-up; the owner, 2026-11-14: "do what claude code does"): Claude Code 2.1.325's
 * Read refuses one in its validateInput, after its binary kinds (its g4t and sP), in its words ("Cannot read '…': this path
 * names a device or process file that this tool does not read."): /dev/zero and the like, a terminal, a process's open files
 * and its environ, cmdline, memory maps and status, followed through /proc/…/root and /proc/…/task/…, at most 8 times. A
 * path through its own /proc/self/cwd counts from where Grok's commands are (BASE), as Claude Code's from its own folder.
 */
const DEVICE_FILES = new Set(["/dev/zero", "/dev/random", "/dev/urandom", "/dev/full", "/dev/stdin", "/dev/tty", "/dev/console", "/proc/kmsg", "/proc/kcore", "/proc/vmcore", "/dev/stdout", "/dev/stderr", "/dev/fd/0", "/dev/fd/1", "/dev/fd/2"]);
const PROC_ROOT = /^\/proc\/[^/]+\/root(?=\/)/, PROC_TASK = /^(\/proc\/[^/]+)\/task\/[^/]+(?=\/)/;
const PROC_CWD = new RegExp("^/proc/(?:self|" + process.pid + ")/cwd(?=/)");
const THROUGH_PROC = /^\/proc\/[^/]+\/cwd\/|^\/proc\/[^/]+\/fd\/\d+\/|^\/dev\/fd\/\d+\/|^\/dev\/(?:stdin|stdout|stderr)\/|^\/proc\/[^/]+\/map_files(\/|$)/;
const OTHERS_FD = new RegExp("^/proc/(?!self/|" + process.pid + "/)[^/]+/fd/\\d+$");
const TERMINAL = /^\/dev\/(?:pts\/(?:\d+|ptmx)|ptmx|tty[^/]*)$/;
const PROC_INFO = /^\/proc\/[^/]+\/(environ|cmdline|auxv|maps|smaps|smaps_rollup|numa_maps|pagemap|mem|stat|statm|status|syscall|stack)$/;
export function deviceFile(p) {
  let s = normalize(String(p));
  for (let n = 0; ; n++) {
    if (PROC_CWD.test(s)) s = normalize(s.replace(PROC_CWD, () => BASE));
    if (DEVICE_FILES.has(s) || TERMINAL.test(s) || THROUGH_PROC.test(s) || OTHERS_FD.test(s) || (s.startsWith("/proc/") && (s.endsWith("/fd/0") || s.endsWith("/fd/1") || s.endsWith("/fd/2"))) || PROC_INFO.test(s)) return true;
    const r = s.replace(PROC_ROOT, "").replace(PROC_TASK, "$1");
    if (r === s) return false;
    if (n >= 8) return true;
    s = r;
  }
}
/** A path or a message as Claude Code shows it: a control character written as "&#N;" (its Hc). */
const shownChars = (x) => String(x).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, (ch) => "&#" + ch.charCodeAt(0) + ";");
export const DEVICE_REFUSED = (path) => "Cannot read '" + shownChars(path) + "': this path names a device or process file that this tool does not read.";
/** The longest path read, write and edit take (Claude Code 2.1.325's, its file tools' own limit). */
export const PATH_MAX = 4096;
/**
 * A FILE TOOL'S PATH, AS CLAUDE CODE 2.1.325'S READ, WRITE AND EDIT CHECK IT FIRST (their validateInput, in its order and its
 * words, Coder's tool name and its `path` for theirs; round 6): no null byte; at most PATH_MAX characters; and not one that
 * ends in white space once its "." and ".." are resolved (its trim takes the white space at the ends of what was given, but
 * not of a part a "." or ".." leaves last, such as "notes /."): toolPath taken twice gives another path. → the refusal, or "".
 */
export function pathProblem(tool, p) {
  if (hasNul(p)) return nulPathName(tool) + " cannot contain null bytes (\\0). Remove the null byte and try again.";
  if (p.length > PATH_MAX) return tool + " path has " + p.length + " characters, and " + tool + " takes at most " + PATH_MAX + ". Resolve any \"./\" and \"../\" parts, drop any white space around the path, and send it again.";
  const q = toolPath(p);
  // (On Windows, a hidden stream of a file: coder-winpath.mjs winNameProblem, 2026-12-22. A name no file should get: newNameProblem.)
  if (process.platform === "win32") { const w = winNameProblem(q); if (w) return w; }
  if (toolPath(q) !== q) return tool + " path ends in white space once its \".\" and \"..\" are resolved, and " + tool + " refuses such a path. If the white space is not meant, send the path without it. " + tool + " cannot open a file whose own name ends in white space.";
  return "";
}
/**
 * THE MACHINE'S PART OF THOSE CHECKS (fileInputProblem), for write and edit, made before their hooks (Coder's loop asks for it
 * with its own call of this script, "file_check") and again as each runs: "ok", or the refusal. A path these tools refuse
 * after their hooks (outside the project, in .git, a link) is left for then.
 */
// (And the cell's source as it is now, after "ok", for the card's change: a card had shown only the new lines, and nothing at all
// for a cell to be deleted. 2026-12-22.)
const NB_OLD_SHOWN = 20_000;
export async function toolFileCheck({ tool = "", args = {}, guard = false } = {}) {
  if (tool === "write") await writeFirst(args, { guard: guard === true });
  else if (tool === "edit") await editFirst(args, { guard: guard === true });
  // (A notebook outside the working folders, by its own path or through a link, is left for the run too, where Coder's loop
  // asks on its card: this check had refused it before any card, so NotebookEdit alone could never be allowed. 2026-12-14.)
  else if (tool === "notebook_edit") { try { const x = await notebookFirst(args); return x.edit_mode === "insert" ? "ok" : "ok\n" + nbSource(x.nb.cells[x.at].source).slice(0, NB_OLD_SHOWN); } catch (e) { if (!(e instanceof ToolError && /^that path (is|leads) outside the project\b/.test(String(e.message)))) throw e; } }
  return "ok";
}

/**
 * HOW MUCH ONE READ GIVES, SET BY THE OWNER ("Go Claude Code way", batch 8, 2026-11-22, audit MISS-79; Claude Code's tools
 * reference: "By default one call returns at most 25,000 tokens, or the value you set in CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS";
 * its env-vars page: "Override the default token limit for file reads, which is 25,000 tokens"): Coder's machine passes the
 * environment's (or the repository's settings') CODER_FILE_READ_MAX_OUTPUT_TOKENS or CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS
 * as read_chars, its tokens at 4 characters each. A read with allow_large still goes by the room left. Pictures, PDFs and
 * notebooks keep their own limits, as in Claude Code.
 */
export function readCharsOf(chars) { const n = Math.floor(Number(chars)); return Number.isFinite(n) && n > 0 ? Math.min(Math.max(n, 400), READ_LARGE_CHARS) : READ_CHARS; }
/** A yes given as true, or as the text "true" (Grok sends one now and then). */
const yes = (v) => v === true || (typeof v === "string" && v.trim().toLowerCase() === "true");
/** How much an allow_large read may give: the room Coder's loop says is left, never less than a usual read. */
const largeCap = (maxChars, usual) => Math.min(Math.max(Math.floor(Number(maxChars) || 0), usual), READ_LARGE_CHARS);
export async function toolRead({ path, offset, limit, pages = "", allow_large = false, max_chars, read_chars, facts = false }) {
  // (Claude Code's checks before its hooks first, in its order: fileInputProblem.)
  const first = fileInputProblem("read", { path, offset, limit, pages, allow_large }) || fileInputProblem("read", { path }, "after");
  if (first) fail(first);
  // (A missing file, with Edit's "Did you mean …?", which Claude Code's Read adds too: 2026-12-22.)
  const { abs, rel } = await inside(path, { mustExist: true, output: true, tool: "read" }).catch(async (e) => { if (e instanceof ToolError && String(e.message).startsWith("no such file: ")) fail(e.message + shownChars(await didYouMean(toolPath(path)))); throw e; });
  // A PIPE OR A DEVICE is refused, as Claude Code's Read does ("is a pipe or a device"): reading one could wait forever.
  const kind = await stat(abs);
  // (A picture's name on a pipe or a device is read, up to 128 MB, as Claude Code's Read does: readPicture.)
  if (!kind.isFile() && !kind.isDirectory() && !PIC_KINDS[extname(abs).toLowerCase()]) fail(rel + " is a pipe or a device, not a file; it cannot be read");
  const ext = extname(abs).toLowerCase();
  if (PIC_KINDS[ext]) return readPicture(abs, rel, PIC_KINDS[ext], facts === true);
  if (ext === ".pdf") return readPdf(abs, rel, pages, facts === true);
  if (kind.isFile() && binaryExt(abs)) fail(BINARY_REFUSED(ext));
  if (ext === ".ipynb") {
    await plainText(abs, rel, NOTEBOOK_MAX_BYTES, "read some of its cells with a command or a short script");
    const nbBuf = await readFile(abs);
    const nb = await readNotebook(nbBuf.toString("utf8"), rel, offset, limit);
    // Read, so write may replace it now (as Claude Code's Write, once a notebook is read), and a change to it is told.
    // (Only some of its cells: not read whole, so neither write nor notebook_edit changes it, as there.)
    if (nb && nb.part) { await remember(abs, nbBuf); await markPartial(abs); return nb.text; }
    if (nb !== null) { await remember(abs, nbBuf); return nb; }
  }
  // (A file with NUL bytes is read, with Claude Code 2.1.325's note, as any file that is not text: Coder had refused it as
  // binary, in its own words. Round 4.)
  // A PART OF A BIG TEXT FILE (audit M-a-10): Claude Code refuses only a whole read of a big file and reads a larger one in
  // pages with offset and limit. Over READ_MAX_BYTES, a read that names offset or limit streams the file instead of loading it.
  // (With allow_large too, with the room it gives: such a part of a file over READ_MAX_BYTES was refused as too big.)
  if (kind.isFile() && kind.size > READ_MAX_BYTES && ((offset !== undefined && offset !== null && offset !== "") || Number(limit) > 0)) return readBigPart(abs, rel, offset, limit, yes(allow_large) ? largeCap(max_chars, readCharsOf(read_chars)) : readCharsOf(read_chars));
  await plainText(abs, rel, READ_MAX_BYTES, undefined, { anyBytes: true });
  const buf = await readFile(abs);
  // (A file of Coder's memory, its index or a topic file, made harmless as Claude Code's "recalled memory notes" are: memorySafe.)
  const memFile = process.env.CODER_MEMORY_FILE;
  const text = isMemoryPath(toolPath(path), memFile) || isMemoryPath(abs, memFile) ? memorySafe(fileText(buf)) : fileText(buf);
  const notText = notTextOf(buf);
  const oldText = notText ? "\n" + notTextNote(notText) : "";
  // (Noted as read only once the read shows lines: one that fails or shows nothing keeps the old record and its partial
  // mark, as Claude Code's read-before-edit check. Audit L-machine-04.)
  // ITS RESULT OBJECT, FOR THE POSTTOOLUSE HOOKS, when Coder's loop asks (`facts`): Claude Code's Read output for a text file,
  // { type: "text", file: { filePath, content, numLines, startLine, totalLines } }, the lines given without their numbers.
  // (The owner, 2026-11-14: "Fix base on Claude Code docs, please".)
  // (truncatedByTokenCap: true when a whole-file read was paged because it passed the limit, as Claude Code's Read sets it.)
  const told = (t, content, numLines, startLine, totalLines, capped = false) => (facts === true && content.length <= FACTS_TEXT_MAX ? { text: t, facts: { type: "text", file: { filePath: abs, content, numLines, startLine, totalLines, ...(capped ? { truncatedByTokenCap: true } : {}) } } } : t);
  if (!text.length) { await remember(abs, buf, { whole: false }); await clearStart(abs); return told(rel + " exists, but it is empty.", "", 0, 1, 0); }
  const lines = text.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop(); // the last newline ends a line; it is not one
  const total = lines.length;
  const asked = (offset !== undefined && offset !== null && offset !== "") || Number(limit) > 0;
  const from = Math.max(1, Math.floor(Number(offset) || 1));
  if (from > total) return told(rel + " has " + total + " line" + (total === 1 ? "" : "s") + ": offset " + from + " is past its end.", "", 0, from, total);
  const large = yes(allow_large);
  const usual = readCharsOf(read_chars);
  const cap = large ? largeCap(max_chars, usual) : usual;
  const size = Buffer.byteLength(text);
  if (!asked && !large && size > READ_WHOLE_MAX) fail(rel + " is " + kb(size) + ", over the 256 KB a whole read takes: read a part with offset and limit, search it with grep, or set allow_large when you truly need all of it at once");
  // (No limit given: up to 2,000 lines, as Claude Code's Read: READ_DEFAULT_LINES.)
  // (allow_large, Coder's own way to read all of a file at once, keeps its whole read.)
  const want = Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), READ_LINES_MAX) : large ? READ_LINES_MAX : READ_DEFAULT_LINES;
  const end = Math.min(total, from - 1 + want);
  // WHOLE LINES, NEVER CUT (the owner, 2026-11-08: "Yea fix those 4"; Claude Code 2.1.319, tried side by side: a
  // 20,000-character line came back whole). Coder cut every line at 2,000 characters before, so the rest of a long line
  // (minified code, a long paragraph) was never seen.
  const rowOf = (i) => String(i + 1).padStart(6) + "\t" + lines[i];
  // A LINE TOO BIG FOR ONE READ BY ITSELF (Claude Code leaves it for a read of its own, "showing lines 1-1 of 4 … Call
  // Read with offset=2 limit=1", and that read is over its limit too): a whole read stops before it, and a read that
  // starts at it says so, with the ways to see it.
  const tooLong = (i) => "line " + (i + 1) + " of " + rel + " is " + kb(Buffer.byteLength(lines[i])) + " by itself, more than one read takes (about " + Math.round(cap / 1000) + ",000 characters): " + (large ? "" : "set allow_large to read it whole, or ") + "show a part of it with bash, e.g. sed -n " + (i + 1) + "p " + shq(rel) + " | cut -c1-50000";
  // How many lines from index `start` fit in one usual read: the limit to suggest next (exact, as lines differ).
  const fitting = (start) => { let u = 0, k = 0; for (let i = start; i < total && k < READ_LINES_MAX; i++) { const r = rowOf(i).length + 1; if (k && u + r > usual) break; u += r; k++; } return k; };
  const rows = [];
  let used = 0;
  for (let i = from - 1; i < end; i++) {
    const row = rowOf(i);
    if (rows.length && used + row.length + 1 > cap) break; // whole lines only, never a cut in the middle
    if (!rows.length && row.length + 1 > cap) fail(tooLong(i));
    rows.push(row);
    used += row.length + 1;
  }
  const last = from - 1 + rows.length;
  // A part that was asked for and does not fit is refused, as in Claude Code; a whole-file read gets its first part.
  if (asked && last < end) fail("lines " + from + "-" + end + " of " + rel + " come to more than about " + Math.round(cap / 1000) + ",000 characters: ask for fewer lines (limit), search with grep" + (large ? "" : ", or set allow_large when you truly need them all at once"));
  await remember(abs, buf, { whole: false });
  const body = rows.join("\n");
  const gave = (t) => told(t, lines.slice(from - 1, last).join("\n"), rows.length, from, total, !asked && last < total);
  if (asked && (from > 1 || last < total)) await markPart(abs);
  if (last >= total) { if (!asked) await clearStart(abs); return gave(body + oldText); }
  const next = "offset " + (last + 1) + " and limit " + fitting(last);
  if (!asked) await markPartial(abs); // write will not replace it until the rest is read
  return gave(body + (asked
    ? "\n[lines " + from + "-" + last + " of " + total + "; read more with " + next + "]"
    : "\n[PARTIAL view: lines " + from + "-" + last + " of " + total + " (about " + kb(Buffer.byteLength(lines.slice(from - 1, last).join("\n")) + 1) + " of " + kb(size) + "). Read more with " + next + ". " + PARTIAL_HINT + "]") + oldText);
}
/**
 * Lines offset..offset+limit-1 of a file over READ_MAX_BYTES, read as a stream: only those lines are kept in memory.
 * (2026-12-22: its lines are counted as a smaller file's are, by the line feed alone; Node's own line reader also ended one at a
 * lone CR, U+2028 and U+2029, so an edit's or grep's line numbers did not fit it. UTF-16LE is decoded, a file that is not text has
 * its note, the person's own read size holds, and with no limit it gives up to READ_DEFAULT_LINES, as for any other file.)
 */
async function readBigPart(abs, rel, offset, limit, cap = READ_CHARS) {
  const from = Math.max(1, Math.floor(Number(offset) || 1));
  const want = Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), READ_LINES_MAX) : READ_DEFAULT_LINES;
  const end = from - 1 + want;
  const rows = [];
  let used = 0, n = 1, over = false, line = "", any = false, broke = false, first = null, le = false, notText = "", out = null, strict = null;
  const kept = () => n >= from && n <= end && !over;
  const done = () => {
    if (!kept()) return;
    const row = String(n).padStart(6) + "\t" + line;
    if (used + row.length + 1 > cap) { over = true; return; }
    rows.push(row); used += row.length + 1;
  };
  const take = (text) => {
    let at = 0;
    for (;;) {
      const k = text.indexOf("\n", at), piece = kept() ? text.slice(at, k < 0 ? undefined : k) : "";
      // (A line past one read's room is not gathered whole: it is refused anyway.)
      if (piece && line.length <= cap) line += piece;
      if (k < 0) { if (at < text.length) any = true; return; }
      done(); n++; line = ""; any = false; at = k + 1;
    }
  };
  const size = (await stat(abs)).size;
  const { createReadStream } = await import("node:fs");
  for await (const b of createReadStream(abs, { highWaterMark: 1 << 20 })) {
    if (!first) {
      first = b;
      le = utf16Of(b) === "le" || looksUtf16le(b);
      const head = notTextOf(b.subarray(0, 8000), size);
      notText = head === "not_utf8" ? "" : head;
      out = new TextDecoder(le ? "utf-16le" : "utf-8", { ignoreBOM: !le });
      if (!le && !notText) strict = new TextDecoder("utf-8", { fatal: true });
    }
    if (strict && !broke) { try { strict.decode(b, { stream: true }); } catch { broke = true; } }
    take(out.decode(b, { stream: true }));
  }
  if (out && !(le && size % 2)) take(out.decode());
  if (strict && !broke) { try { strict.decode(); } catch { broke = true; } }
  if (broke) notText = "not_utf8";
  const total = any ? n : n - 1; // (the last line feed ends a line; it is not one more)
  if (any) done();
  if (from > total) return rel + " has " + total + " line" + (total === 1 ? "" : "s") + ": offset " + from + " is past its end.";
  if (over) fail("lines " + from + "-" + Math.min(end, total) + " of " + rel + " come to more than about " + Math.round(cap / 1000) + ",000 characters: ask for fewer lines (limit), or search with grep");
  // Its time and size only are noted (too big to follow line by line), so a later change is still told.
  await remember(abs, { length: Infinity }, { whole: false });
  await markPart(abs);
  const last = from - 1 + rows.length;
  return rows.join("\n") + (last < total ? "\n[lines " + from + "-" + last + " of " + total + "; read more with offset " + (last + 1) + "]" : "") + (notText ? "\n" + notTextNote(notText) : "");
}
/**
 * WHAT A PARTIAL VIEW ADDS (the owner, 2026-11-08: "ok yes"; Claude Code's own note, tried in this session: "Do NOT
 * answer from this page alone if the answer may be further in the file"): Grok reads the rest before answering.
 */
/** Claude Code's Read: "With no limit given, a read returns up to 2,000 lines." */
export const READ_DEFAULT_LINES = 2000;
export const PARTIAL_HINT = "Do not answer from this part alone if the answer may be further in the file.";
/**
 * A FILE THAT IS NOT VALID UTF-8 (an old encoding such as Windows-1252, or binary with no zero byte): said after its
 * lines, as Claude Code's Read says it (the owner, 2026-11-08: "Yea fix that"; tried side by side: "[This file is not
 * valid UTF-8: it uses a legacy encoding such as Windows-1252, Shift-JIS or GBK, or it is binary. Its undecodable bytes
 * show above as U+FFFD. Edit and Write will refuse it: …]"). Before, Coder saw the � with no word of why, and a write
 * then saved the � over the real letters. Coder's edit and write refuse such a file now, as Claude Code's do, so the note is
 * Claude Code 2.1.325's own, word for word from its raw program, with Coder's tool names and "the owner" (2026-11-14, round 3).
 */
export const notTextNote = (kind) => (kind === "utf16odd" ? "[This file starts with the UTF-16LE byte-order mark (FF FE) but has an odd number of bytes. Its last byte is not shown above. edit will refuse it until its length is fixed; write can replace it.]" : "[This file " + NOT_TEXT_WHY[kind] + "." + (kind === "not_utf8" ? " Its undecodable bytes show above as U+FFFD." : "") + " edit and write will refuse it: to change it, use a shell command that keeps its encoding and other bytes, or ask the owner whether to convert it to UTF-8 or repair it.]");
export const NOT_UTF8_NOTE = notTextNote("not_utf8");
/**
 * WHY WRITE AND EDIT REFUSE A FILE THAT IS NOT TEXT (notTextOf), in Claude Code 2.1.325's words (its one text for both tools,
 * one sentence for each kind, from its raw program; the path first, as Coder's file tools name the file), with Coder's tool
 * name and "the owner".
 */
export const notTextRefused = (kind) => (kind === "utf16odd" ? "starts with the UTF-16LE byte-order mark (FF FE) but has an odd number of bytes. Saving it would drop its last byte, so nothing was written. Fix its length with a shell command, or ask the owner, then read it again." : NOT_TEXT_WHY[kind] + ". These tools write UTF-8 (or UTF-16LE behind its byte-order mark) and never convert a file's encoding on their own, so nothing was written. If the file is text, make the change with a shell command that reads and writes it in its own encoding (iconv, or PowerShell Get-Content/Set-Content -Encoding" + (kind === "not_utf8" ? "; for damaged UTF-8, a command that works on bytes, such as LC_ALL=C sed" : "") + ") and keeps its other bytes, or ask the owner whether to convert it to UTF-8 or repair it first. To replace the whole file with new UTF-8 text anyway, delete it first, then write it.");
// (Claude Code v2.1.296+: Edit and NotebookEdit refuse a file that is not valid UTF-8 in these words, word for word, with no
// file name before them; since v2.1.299 Write refuses one too, whatever the new text: batch 8 W1, 2026-12-09.)
/** Sign-in files the file tools never write (batch 8 W3). */
export const CREDENTIAL_FILES = new Set([".credentials.json", ".git-credentials", ".netrc", "_netrc"]);
export const NOT_UTF8_REFUSED = notTextRefused("not_utf8");
// (One wording for write, edit and notebook_edit, as Claude Code 2.1.355 has: tried side by side, 2026-12-22.)
export const CC_NOT_UTF8 = "File " + NOT_UTF8_REFUSED;
/** The refusal for a file that is not text, named: Claude Code's own words (no name) for one that is not valid UTF-8. */
export const textRefusal = (rel, kind) => (kind === "not_utf8" ? CC_NOT_UTF8 : rel + " " + notTextRefused(kind));

/**
 * WRITE, WITH CLAUDE CODE'S CHECKS (the owner, 2026-11-08: "Compare it to claude code write ones and make sure they need
 * fixing"; each tried side by side with Claude Code's real Write, 2.1.319):
 * - a path that is itself a link is refused, its target named ("Refusing to write …/link.txt: it is a symbolic link.
 *   Write to the link's target path instead: …/target.txt."); a file inside a linked folder is written, as there;
 * - a file read only partly (a PARTIAL view), or a notebook not read in this chat, is not replaced until it is read
 *   ("File has not been read yet. Read it first before writing to it."): Coder replaced them, losing what it never saw;
 * - a file that is not valid UTF-8 (an old encoding, or binary) is not replaced ("File is not valid UTF-8: … nothing was
 *   written …"): Coder saved the U+FFFD read showed over the real letters; and a UTF-16LE file keeps its UTF-16LE.
 * A new file is written as before. (One not read was too, as Claude Code's newer models do, until 2026-12-14: writeFirst.)
 */
export const WRITE_NOT_READ = "has not been read yet. Read it first before writing to it";
/**
 * WRITE, SECOND PASS (the owner, 2026-11-08: "first of all, we gotta go look on Claude Code's write tool and see what it
 * does and see what ours does. And then … after we copy or use what they do, then we can actually start testing it"; each
 * tried for real with Claude Code's own Write, 2.1.319):
 * - a file read or written in this chat that has changed since, and not been shown again, is not replaced ("File has been
 *   modified since read, either by the user or by a linter. Read it again before attempting to write it."), whether a
 *   command or something in the background changed it; only its time changing (the same bytes) is not a change; once
 *   read again, or once the note after a command has shown the change, it may be;
 * - a file read only partly stays so after a command shows it (`cat`, `head`): Claude Code still said "File has not been
 *   read yet" (its `cat` of 141 KB came back cut); Coder took the command for a whole read;
 * - a UTF-8 file that starts with a byte-order mark keeps it;
 * - a folder: "<path> is a directory, not a file. To create a file inside it, include the file name in file_path.";
 * - its words: "File created successfully at: <path>" and "The file <path> has been updated successfully.", each with
 *   "(file state is current in your context — no need to Read it back)". Coder said "wrote a.txt (2 lines)", counting
 *   the line break at the end as one more line.
 */
// (2026-11-27: Claude Code's own words, whole: "File has been modified since read, either by the user or by a linter. Read it
// again before attempting to write it." Coder had put the path first and its own reasons in the middle.)
export const WRITE_CHANGED = "File has been modified since read, either by the user or by a linter. Read it again before attempting to write it";
export const WRITE_FRESH = " (file state is current in your context — no need to Read it back)";
/** Claude Code's own words (tried for real, 2026-11-09), with Coder's tool names. */
export const WRITE_START = "You were given only the start of this file, and nothing shows that you have since read all of it in one call, so a write could lose the rest. To change part of it, use edit. To replace it whole, first read it in one call with no offset or limit. If read returns only a page or says the file is too large, read it again with allow_large: true. If even that cannot return all of it, use edit.";
const UTF8_HEAD = 8 * 1024 * 1024;
/**
 * WHAT A WRITE CHANGED, FOR THE CHAT (the owner, 2026-11-09: "Go ahead and do those"; Claude Code shows a new file's lines
 * under its Write, "Wrote N lines to …", and a replaced file's diff, "N additions and M removals", folded with "+N lines"
 * to open): only when Coder's app asks (`show_change`), after the tool's answer behind WRITE_MARK; never told to Grok
 * (Claude Code's model gets only its short result). The first WRITE_SHOW_LINES lines and WRITE_SHOW_CHARS characters are
 * kept (the chat's record stays small; its "See changes" has everything); no diff past WRITE_DIFF_MAX characters a side
 * (Claude Code skips its diff past about 10 MB). The diff is the machine's own `diff -U3`.
 */
export const WRITE_MARK = "\u0000coder-write\u0000";
export const WRITE_SHOW_LINES = 120, WRITE_SHOW_CHARS = 8000, WRITE_DIFF_MAX = 10 * 1024 * 1024; // (Claude Code: "When the old content is over about 10 MB, the diff is skipped.")
/**
 * CLAUDE CODE'S gitDiff ON A WRITE OR EDIT RESULT (the 2026-11-23 sheet rows): for a file in a git repository, { filename,
 * status: "modified" or "added", additions, deletions, changes, patch, repository: the GitHub owner/repo when the remote is
 * on GitHub }. Null outside a repository.
 */
export async function gitDiffOf(abs, isNew, hunks) {
  const dir = dirname(abs);
  const top = await runProg("git", ["-C", dir, "rev-parse", "--show-toplevel"], { timeoutMs: 5000, max: 65536 });
  if (top.code !== 0) return null;
  const root = String(top.out).trim();
  const rem = await runProg("git", ["-C", root, "remote", "get-url", "origin"], { timeoutMs: 5000, max: 65536 });
  const m = rem.code === 0 ? /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\s*$/.exec(String(rem.out)) : null;
  let additions = 0, deletions = 0; const patch = [];
  for (const h of Array.isArray(hunks) ? hunks : []) {
    patch.push("@@ -" + h.oldStart + "," + h.oldLines + " +" + h.newStart + "," + h.newLines + " @@", ...(h.lines || []));
    for (const l of h.lines || []) { if (l[0] === "+") additions++; else if (l[0] === "-") deletions++; }
  }
  return { filename: relative(root, abs), status: isNew ? "added" : "modified", additions, deletions, changes: additions + deletions, patch: patch.join("\n"), ...(m ? { repository: m[1] + "/" + m[2] } : {}) };
}
/**
 * A TOOL'S OWN RESULT OBJECT, FOR THE HOOKS (the owner, 2026-11-14: "start fixing and filling in gaps on those tools";
 * Claude Code's hooks reference: PostToolUse gets "the tool's structured Output object", such as Grep's mode, numFiles and
 * filenames). A tool that has one returns { text, facts }: Grok gets `text`; the run prints FACTS_MARK, the facts as one
 * line of JSON, a newline, then the text (the facts first, so a long text cut short never breaks them); Coder's loop
 * takes them off (factsAnswer, coder-agent.mjs) and gives them to the PostToolUse hooks with the call's output.
 */
export const FACTS_MARK = "\u0000coder-facts\u0000";
/** What a tool's run prints for its answer: its text, or its facts and text behind FACTS_MARK. */
export const printedAnswer = (res) => (res && typeof res === "object" && typeof res.text === "string" ? (res.facts && typeof res.facts === "object" ? FACTS_MARK + JSON.stringify(res.facts) + "\n" + res.text : res.text) : String(res));
/** A text's lines as read counts them: the last line break ends a line, it is not one more. */
const textLines = (t) => { if (t === "") return []; const a = t.split("\n"); if (a[a.length - 1] === "") a.pop(); return a; };
/**
 * A UNIFIED DIFF'S HUNKS AS CLAUDE CODE'S structuredPatch HOLDS THEM: { oldStart, oldLines, newStart, newLines, lines }, each
 * line with its " ", "-" or "+" (the result objects of Write and Edit, for the PostToolUse hooks; 2026-11-14).
 */
export function hunksOf(rows) {
  const out = [];
  let h = null;
  for (const l of rows) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (m) { h = { oldStart: Number(m[1]), oldLines: m[2] === undefined ? 1 : Number(m[2]), newStart: Number(m[3]), newLines: m[4] === undefined ? 1 : Number(m[4]), lines: [] }; out.push(h); continue; }
    if (h && /^[ +\-\\]/.test(l)) h.lines.push(l);
  }
  return out;
}
/** The most of a file's text a write's or an edit's result object carries (past it, Claude Code's "too large to include": null). */
export const FACTS_TEXT_MAX = 1_000_000;
/** The most cells plainDiff compares; past it, what lies between the first and the last changed line is one change. */
const PLAIN_DIFF_MAX = 4_000_000;
/** A unified diff's rows from its first "@@", three lines around each change, as `diff -U3` prints them (writeChange, where there is no diff). */
export function plainDiff(was, now) {
  const cut = (t) => { const l = t.split("\n"), open = l[l.length - 1] !== ""; if (!open) l.pop(); return { l, open }; };
  const a = cut(was), b = cut(now), A = a.l.map((x, i) => (a.open && i === a.l.length - 1 ? x + "\n\\ No newline at end of file" : x)), B = b.l.map((x, i) => (b.open && i === b.l.length - 1 ? x + "\n\\ No newline at end of file" : x));
  let s = 0, e = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s++;
  while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const x = A.slice(s, A.length - e), y = B.slice(s, B.length - e), ops = [];
  if (x.length * y.length <= PLAIN_DIFF_MAX) {
    const w = y.length + 1, len = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    for (let i = 0, j = 0; i < x.length || j < y.length;) {
      if (i < x.length && j < y.length && x[i] === y[j]) { ops.push([" ", x[i]]); i++; j++; } else if (i < x.length && (j >= y.length || len[(i + 1) * w + j] >= len[i * w + j + 1])) ops.push(["-", x[i++]]); else ops.push(["+", y[j++]]);
    }
  } else ops.push(...x.map((l) => ["-", l]), ...y.map((l) => ["+", l]));
  if (!ops.length) return [];
  const all = [...A.slice(Math.max(0, s - 3), s).map((l) => [" ", l]), ...ops, ...A.slice(A.length - e, A.length - e + 3).map((l) => [" ", l])];
  let oldAt = Math.max(0, s - 3) + 1, newAt = oldAt;
  const out = [];
  for (let k = 0; k < all.length;) {
    // (The next hunk: from three lines before a change to three after the last one within six of it.)
    let c = k; while (c < all.length && all[c][0] === " ") c++;
    if (c >= all.length) break;
    const from = Math.max(k, c - 3); oldAt += from - k; newAt += from - k;
    let last = c;
    for (let j = c; j < all.length && j - last <= 6; j++) if (all[j][0] !== " ") last = j;
    const to = Math.min(all.length, last + 4), part = all.slice(from, to), o = part.filter((z) => z[0] !== "+").length, n = part.filter((z) => z[0] !== "-").length;
    const range = (at, count) => (count === 1 ? String(at) : (count ? at : at - 1) + "," + count);
    out.push("@@ -" + range(oldAt, o) + " +" + range(newAt, n) + " @@", ...part.flatMap(([m, l]) => (m + l).split("\n")));
    oldAt += o; newAt += n; k = to;
  }
  return out;
}
async function writeChange(oldText, newText, got = null) {
  // A WINDOWS FILE'S LINES WITHOUT THEIR HIDDEN "\r" (live test, 2026-11-09: copying the change under the step gave a blank
  // line after each line; the owner: "Yes fix"): the texts are compared with their line endings set aside, as Claude
  // Code's change is (its own record of the same edit: "-first", "+FIRST"), so a line whose ending alone changed is not
  // counted as changed either.
  const lf = (t) => (typeof t === "string" ? t.replace(/\r\n/g, "\n") : t);
  oldText = lf(oldText); newText = lf(newText);
  const keep = (rows, add, del, kind) => {
    const lines = []; let used = 0;
    for (const l of rows) {
      const one = l.length > 1000 ? l.slice(0, 1000) + "…" : l;
      if (lines.length >= WRITE_SHOW_LINES || (lines.length && used + one.length > WRITE_SHOW_CHARS)) break;
      lines.push(one); used += one.length + 1;
    }
    return { kind, add, del, lines, ...(rows.length > lines.length ? { more: rows.length - lines.length } : {}) };
  };
  if (oldText === null) { const rows = textLines(newText).map((l) => "+" + l); return keep(rows, rows.length, 0, "create"); }
  if (typeof oldText !== "string" || oldText.length > WRITE_DIFF_MAX || newText.length > WRITE_DIFF_MAX) return { kind: "update", big: true };
  const dir = await mkdtemp(join(tmpdir(), "coder-wdiff-"));
  try {
    await writeFile(join(dir, "was"), oldText);
    await writeFile(join(dir, "now"), newText);
    const r = await runProg("diff", ["-U3", join(dir, "was"), join(dir, "now")], { timeoutMs: 20_000, max: 16 * 1024 * 1024 });
    // (A computer with no `diff` program, as Windows without Git's own folder of them on its PATH: the change showed no lines at
    // all, and a hook got an empty patch. Worked out here then: plainDiff, 2026-12-22.)
    if (r.code !== 0 && r.code !== 1 && r.code !== -2) return { kind: "update", big: true };
    const rows = r.code === -2 ? plainDiff(oldText, newText) : r.out.toString("utf8").split("\n").slice(2);
    if (rows.length && rows[rows.length - 1] === "") rows.pop();
    if (got && rows.reduce((a, l) => a + l.length + 1, 0) <= FACTS_TEXT_MAX) got.hunks = hunksOf(rows);
    let add = 0, del = 0;
    for (const l of rows) { if (l[0] === "+") add++; else if (l[0] === "-") del++; }
    return keep(rows, add, del, "update");
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
/**
 * THE MEMORY FILE'S SIZE, AFTER A WRITE TO IT (Claude Code: "After Claude writes to MEMORY.md, Claude Code measures the file
 * against the 200-line and 25KB read limits"; its error: "Error: this write left the memory index at MEMORY.md at 214
 * lines, over its 200-line read limit. The write succeeded, but everything past the limit is silently dropped each time the
 * index is loaded — entries at the end are already invisible to readers. Rewrite it to under 140 lines now: …"). Coder
 * loads the first MEMORY_READ_MAX bytes of it (server.mjs, MEMORY_MAX) and, since 2026-12-01, only its first 200 lines
 * (memoryLoaded), so both are the error.
 */
export const MEMORY_READ_MAX = 25_000, MEMORY_LINES_MAX = 200;
/**
 * WHAT OF THE MEMORY FILE LOADS (M-r2-33; Claude Code: "YAML frontmatter and block-level HTML comments are stripped before
 * the index is loaded, so they're excluded from the measurement"): a leading `---` block, and `<!-- -->` blocks outside code
 * fences, taken out before the memory reaches Grok. (The stored file is still capped at its raw size, which the Worker
 * also keeps; changing that cap is left for the owner.)
 */
/**
 * AND ONLY ITS FIRST 200 LINES (2026-12-01; Claude Code's memory docs: "the first 200 lines or 25KB of `MEMORY.md`, whichever
 * comes first, load at session start"; the 25KB is MEMORY_READ_MAX, read by readMemory): lines past MEMORY_LINES_MAX are left
 * out, with a line saying how many and from where (Claude Code 2.1's changelog: "Improved the MEMORY.md truncation warning to
 * say how many lines were cut and where the cut starts").
 */
// (The line break that ends the last line is no line of its own: an index of exactly 200 lines was said to be over, and the
// count of lines left out was one too many. And the 25KB is of what loads, its cut said too. FC20 and FC12, 2026-12-22.)
export function memoryLoaded(text) {
  const all = memoryLoadedAll(text), lines = textLines(all);
  let kept = lines.length > MEMORY_LINES_MAX ? lines.slice(0, MEMORY_LINES_MAX) : null, over = MEMORY_LINES_MAX + "-line";
  if (utf8Size(kept ? kept.join("\n") : all) > MEMORY_READ_MAX) {
    const part = utf8Cut((kept || lines).join("\n"), MEMORY_READ_MAX), at = part.lastIndexOf("\n");
    kept = at > 0 ? part.slice(0, at).split("\n") : [part];
    over = MEMORY_READ_MAX.toLocaleString("en-US") + "-byte";
  }
  if (!kept) return all;
  const cut = lines.length - kept.length;
  if (!cut) return kept.join("\n") + "\n[MEMORY.md is over its " + over + " load limit: the end of its line " + lines.length + " was not loaded. Shorten the index: one line per entry, details in topic files.]";
  return kept.join("\n") + "\n[MEMORY.md is over its " + over + " load limit: " + cut + " more line" + (cut === 1 ? "" : "s") + ", from line " + (kept.length + 1) + " of what loads, were not loaded. Shorten the index: one line per entry, details in topic files.]";
}
function memoryLoadedAll(text) {
  const src = String(text).replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "").split("\n"), out = [];
  let fence = "", open = false;
  for (const l of src) {
    if (open) { if (l.includes("-->")) open = false; continue; }
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = ""; out.push(l); continue; }
    if (f) { fence = f[1]; out.push(l); continue; }
    const c = /^ {0,3}<!--/.exec(l);
    if (c) { if (!l.slice(c[0].length).includes("-->")) open = true; continue; }
    out.push(l);
  }
  return memorySafe(out.join("\n"));
}
/**
 * MEMORY TEXT MADE HARMLESS BEFORE IT REACHES GROK (batch 5, M-f-07; Claude Code 2.1.284: "invisible characters and tags that
 * imitate Claude Code's own markup are neutralized in MEMORY.md and recalled memory notes before they reach Claude"). Its rule
 * for an invisible character, from its raw program (2.1.330): a format, private-use, unassigned, surrogate or
 * default-ignorable character, or a control character other than tab, line feed and carriage return, each removed; the
 * joiners U+200C and U+200D and the variation selectors U+FE0E and U+FE0F kept. Then text shaped like Coder's own markup is
 * defused the way Claude Code defuses its tags (`<system-reminder` becomes `<\system-reminder`): Coder's note opener
 * "(Note from Coder's app" becomes "(\Note from Coder's app", its <command-name> tag "<\command-name>", and each heading
 * Coder's context starts a part with ("YOUR MEMORY FOR THIS REPO", "YOUR MEMORY FOR THIS PROJECT", "THE OWNER'S STYLE", …) gets a "\" in front. For the
 * memory index as it loads (memoryLoaded), the owner's style lines taken from it, and a memory file the read tool shows.
 */
const KEEP_INVISIBLE = new Set([0x200c, 0x200d, 0xfe0e, 0xfe0f]);
const INVISIBLE_RE = /^[\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{DI}]$/u;
export function invisibleChar(ch) {
  const c = String(ch).codePointAt(0);
  if (KEEP_INVISIBLE.has(c) || c === 9 || c === 10 || c === 13) return false;
  return INVISIBLE_RE.test(ch) || c < 32 || (c >= 127 && c <= 159);
}
/**
 * WHAT THE OWNER TYPES, CLEANED (2026-12-19; Claude Code 2.1.277: "invisible Unicode formatting and tag characters in a prompt are
 * removed", and 2.1.316: "plain prompts now send cleaned"): the invisible characters memorySafe removes (invisibleChar), only
 * those that are formatting or default-ignorable ones (zero-width spaces, bidi controls, the tag characters U+E0000 to U+E007F,
 * soft hyphens, …); the joiners U+200C and U+200D and the emoji variation selectors stay, as Claude Code keeps the joiner
 * Persian and Arabic text needs (2.1.282). Private-use and newer characters, and tab, line feed and other control characters,
 * are left as typed. The desktop app's message box does the same before it sends (public/coder.js promptClean).
 */
const PROMPT_HIDDEN_RE = /^[\p{Cf}\p{DI}]$/u;
export function promptSafe(text) {
  let out = "";
  for (const ch of String(text ?? "")) if (!(PROMPT_HIDDEN_RE.test(ch) && invisibleChar(ch))) out += ch;
  return out;
}
export const CODER_HEADINGS = Object.freeze(["THE OWNER'S PERSONAL INSTRUCTIONS", "THE OWNER'S PERSONAL RULE", "THE REPO'S OWN INSTRUCTIONS", "MORE OF THE REPO'S INSTRUCTIONS", "THE REPO'S INSTRUCTIONS FOR THIS FILE", "YOUR MEMORY FOR THIS REPO", "YOUR MEMORY FOR THIS PROJECT", "THE OWNER'S STYLE", "GIT STATUS", "CONNECTOR INSTRUCTIONS", "CONNECTORS NOT SIGNED IN YET"]);
const HEADINGS_RE = new RegExp("(?:" + CODER_HEADINGS.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['\u2019]")).join("|") + ")", "g");
export function memorySafe(text) {
  let out = "";
  for (const ch of String(text ?? "")) if (!invisibleChar(ch)) out += ch;
  return out
    .replace(/\((?=\s*note from coder['\u2019]s app)/gi, "(\\")
    .replace(/<(?=\/?\s*command-name\b)/gi, "<\\")
    .replace(HEADINGS_RE, "\\$&");
}
/** The memory file that is loaded whole with each message: MEMORY.md, and a Mate's own beside it (it said nothing when that one was full: 2026-12-26). */
const isMemoryIndex = (abs) => [process.env.CODER_MEMORY_FILE, process.env.CODER_OWN_MEMORY_FILE].some((m) => m && isAbsolute(m) && abs === resolve(m));
export function memoryNote(buf) {
  // (Measured as it loads: front matter and block comments "are stripped before the index is loaded, so they're excluded from
  // the measurement"; the whole file was measured. FC12, 2026-12-22.)
  const loads = memoryLoadedAll(buf.toString("utf8")), size = utf8Size(loads), lines = textLines(loads).length;
  const keep = "keep one line per entry, and merge or drop stale entries.";
  if (size > MEMORY_READ_MAX) return "Error: this write left the memory file at " + size.toLocaleString("en-US") + " bytes, over its " + MEMORY_READ_MAX.toLocaleString("en-US") + "-byte read limit. The write succeeded, but everything past the limit is silently dropped each time the memory is loaded — entries at the end are already invisible in later chats. Rewrite it to under " + Math.floor(MEMORY_READ_MAX * 0.7).toLocaleString("en-US") + " bytes now: " + keep;
  if (lines > MEMORY_LINES_MAX) return "Error: this write left the memory file at " + lines + " lines, over its " + MEMORY_LINES_MAX + "-line read limit. The write succeeded, but everything past the limit is silently dropped each time the memory is loaded — entries at the end are already invisible in later chats. Rewrite it to under " + Math.floor(MEMORY_LINES_MAX * 0.7) + " lines now: " + keep;
  if (size > MEMORY_READ_MAX * 0.8) return "Note: the memory file is near its " + MEMORY_READ_MAX.toLocaleString("en-US") + "-byte read limit (" + size.toLocaleString("en-US") + " bytes). Shorten it: " + keep;
  // (Near the 200 lines too: memory.md, "Claude Code measures the file against the 200-line and 25KB read limits. If the file
  // is near a limit, Claude Code reminds Claude to shorten it: keep one line per entry, move detail into topic files, and merge
  // or drop stale entries." 2026-12-01.)
  if (lines > MEMORY_LINES_MAX * 0.8) return "Note: the memory file is near its " + MEMORY_LINES_MAX + "-line read limit (" + lines + " lines). Shorten it: keep one line per entry, move detail into topic files, and merge or drop stale entries.";
  return "";
}
/**
 * A LINK ON THE WAY THAT CANNOT BE FOLLOWED (links in a loop, or one that leads nowhere): Claude Code's errors page,
 * "Refusing to write <path>: where it leads on disk could not be determined (a link on the way could not be examined, or
 * the links do not resolve)". Nothing is written and no folder is made through it (Coder gave the raw ELOOP or ENOENT of
 * making the folder, and kept out of other folders only because making it failed).
 */
/** THE FIRST THING ON THE WAY TO A PATH THAT IS A FILE, NOT A FOLDER ("a.txt/b.txt"), or "": said plainly (2026-12-22; it was the raw "EEXIST: file already exists, mkdir …"). */
async function fileOnTheWay(abs) {
  for (let at = dirname(abs); ; at = dirname(at)) {
    let st = null;
    try { st = await stat(at); } catch { st = null; }
    if (st) return st.isDirectory() ? "" : at;
    if (dirname(at) === at) return "";
  }
}
const fileInTheWay = (rel, at) => rel + " cannot be made: " + showPath(at) + " is a file, not a folder.";
async function brokenLinkOnTheWay(abs) {
  for (let at = dirname(abs); ; ) {
    let st = null;
    try { st = await lstat(at); } catch (e) { if (e && e.code === "ELOOP") return true; }
    if (st && st.isSymbolicLink()) { try { await realpath(at); } catch { return true; } }
    const up = dirname(at);
    if (up === at) return false;
    at = up;
  }
}
/**
 * CLAUDE CODE'S OTHER NAMES FOR WRITE'S INPUTS (its changelog: "Fixed Write calls failing validation when a model sends
 * `path`, `file_text`, `file_content` or a stray `description` instead of `file_path` and `content`"), and what it says
 * of them, tried for real (2026-11-09): "Note: Write's parameters are named `file_path` and `content`. `path` was read as
 * `file_path`. `file_content` was read as `content`. `description` was ignored."; the same value twice, "`path` repeated
 * `file_path` and was ignored"; two different values, refused: "Write failed due to the following issue: An unexpected
 * parameter `file_text` was provided". Coder's own names are `path` and `content`.
 */
/** Spaces mean something at a line's end in Markdown (two are a line break): .md and .mdx, in capitals too, as Claude Code 2.1.355 has it (not .markdown, .rmd or .qmd). */
const isMarkdown = (path) => /\.mdx?$/i.test(toolPath(path));
const isSpace = (c) => c !== "\r" && c !== "\n" && c !== "\ufeff" && /\s/.test(c);
/** One line without the spaces and tabs at its end; a "\r" that ends it stays. */
function trimLine(l) {
  const cr = l.endsWith("\r") ? 1 : 0, whole = l.length - cr;
  let k = whole;
  while (k > 0 && isSpace(l[k - 1])) k--;
  return k === whole ? l : l.slice(0, k) + (cr ? "\r" : "");
}
/**
 * SPACES AND TABS AT LINE ENDS ARE LEFT OUT OF NEW TEXT, except in Markdown (2026-12-22; Claude Code 2.1.355, tried side by side):
 * here write's content; edit's new text, place by place, in editTexts. Not the text of an edit with an empty old_string. Line breaks stay as given.
 */
export const newTextFor = (path, text) => (isMarkdown(path) ? text : text.split("\n").map(trimLine).join("\n"));
const WRITE_OTHER_NAMES = { file_path: "path", file_text: "content", file_content: "content" };
function writeInputs(args) {
  const a = args && typeof args === "object" ? args : {};
  const got = { path: a.path, content: a.content }, said = [];
  for (const [other, ours] of Object.entries(WRITE_OTHER_NAMES)) {
    if (typeof a[other] !== "string") continue;
    if (typeof got[ours] !== "string") { got[ours] = a[other]; said.push("`" + other + "` was read as `" + ours + "`."); }
    else if (got[ours] === a[other]) said.push("`" + other + "` repeated `" + ours + "` and was ignored.");
    else fail("write failed due to the following issue: An unexpected parameter `" + other + "` was provided");
  }
  for (const k of Object.keys(a)) if (!["path", "content", "show_change", "check", "facts"].includes(k) && !(k in WRITE_OTHER_NAMES)) said.push("`" + k.slice(0, 40) + "` was ignored.");
  if (typeof got.path === "string" && typeof got.content === "string") got.content = newTextFor(got.path, got.content);
  return { ...got, note: said.length ? "\n\nNote: write's parameters are named `path` and `content`. " + said.slice(0, 10).join(" ") : "" };
}
/** On Windows, a device's name or one ending in a dot or a space, for a file about to be made; one already there (nul.txt is a plain file on Windows 11) may be changed. */
const newNameProblem = (path) => { const w = process.platform === "win32" ? winNameProblem(toolPath(path), true) : ""; if (w) fail(w); };
/**
 * WRITE'S CHECKS ON THE MACHINE BEFORE ITS HOOKS (fileInputProblem; round 6), in Claude Code 2.1.325's order (its Write's
 * validateInput: a folder, then a file given only from its start, then one not read (read only in part; a notebook never
 * read), then one changed since it was read), each in the words write's run gave it. A new file, a link, or a path refused
 * after the hooks (outside the project, .git) is left to the run.
 */
async function writeFirst(args, { guard = false } = {}) {
  const { path } = writeInputs(args);
  let where;
  try { where = await inside(path, { tool: "write" }); } catch (e) { if (e instanceof ToolError) return; throw e; }
  const abs = where.abs, rel = abs === ROOT || abs.startsWith(ROOT + sep) ? where.rel : abs;
  let st = null;
  try { st = await lstat(abs); } catch { st = null; }
  if (!st) newNameProblem(path);
  if (!st || st.isSymbolicLink() || (await brokenLinkOnTheWay(abs))) return;
  if (st.isDirectory()) fail((rel || abs) + " is a directory, not a file. To create a file inside it, include the file name in path.");
  // (A pipe, a device or a socket: refused in Claude Code 2.1.325's words, so writing never waits on one. Round 6's follow-up.)
  if (!st.isFile()) fail(rel + " " + NOT_REGULAR + " Write only creates or overwrites regular files.");
  const seen = await seenEntry(abs);
  if (seen && seen.start) fail(rel + ": " + WRITE_START);
  if (seen && seen.partial) fail(rel + " " + WRITE_NOT_READ + ": you read only part of it (a PARTIAL view), and replacing it would lose the rest. Read the rest of it first.");
  if (seen === null && extname(abs).toLowerCase() === ".ipynb") fail(rel + " " + WRITE_NOT_READ + ": a notebook is read before it is replaced, so no cell or output is lost.");
  // AN EXISTING FILE THIS CHAT NEVER READ, WROTE OR EDITED IS NOT REPLACED (the owner, 2026-12-14: match Claude Code, "Write
  // must have read an existing file first"; audit YELLOW-5: write replaced such a file and said its state was "current in
  // your context", while edit refused the same file). Claude Code's tools reference, Write: "Claude Opus 4.6, Claude Haiku
  // 4.5, and older models always require the read, so a Write to an unread existing file fails with an error … This
  // constraint doesn't apply to new files." Coder had followed the other documented way (newer models: only where reading
  // would need a card, `guard`); now the read is always needed, as for edit, and in edit's words (Claude Code's one text for
  // both: "File has not been read yet. Read it first before writing to it."). What counts as read is what counts for edit:
  // the chat's record of the file (a read, a command that showed it, an @-mentioned file, a write or an edit of Coder's
  // own), inside the folder or outside it. A big file too (edit let one past READ_WHOLE_MAX through until 2026-12-22).
  // (A MEMORY FILE TOO, 2026-12-22, FC9; the reference app's 2.1.347: "Fixed Claude overwriting saved memories that it hadn't read,
  // or lines that another session had added to MEMORY.md": every chat in the project shares them, so one is replaced only as this
  // chat last read or wrote it. An empty one, a new project's index, has nothing to lose. An edit needs no read there, as
  // before: it changes only the text it names.)
  if (seen === null && !(st.size === 0 && process.env.CODER_MEMORY_FILE && isMemoryPath(abs, process.env.CODER_MEMORY_FILE))) fail(EDIT_NOT_READ);
  if (seen && seen.stale) fail(WRITE_CHANGED + ".");
  // Changed since Coder last read or wrote it, and not shown to it since: only its time changing is no change.
  if (seen && (st.mtimeMs !== seen.mtime || st.size !== seen.size) && (st.size !== seen.size || st.size > READ_WHOLE_MAX || fingerprint(await readFile(abs)) !== seen.hash)) fail(WRITE_CHANGED + ".");
}
export async function toolWrite(args) {
  const { path, content, note: namesNote } = writeInputs(args);
  // (Claude Code's checks before its hooks first, in its order, as Coder's loop made them already: fileInputProblem.)
  { const first = fileInputProblem("write", args); if (first) fail(first); }
  await writeFirst(args);
  // (`check`: true or "sync", the file's new text for its language server; what it reports is taken at Coder's next step, and
  // told only to an agent with a shell, as Claude Code tells it: coder-agent.mjs.)
  const show_change = !!(args && args.show_change === true), check = args && (args.check === true || args.check === "sync") ? args.check : false;
  const { abs, rel: inRel } = await inside(path, { tool: "write" });
  // NAMED IN FULL OUTSIDE THE PROJECT'S OWN FOLDER (Claude Code 2.1.304: "Fixed Write results … showing a file outside the
  // working directory as `../../…`; they now show `~/…` or the full path"): a file in one of the chat's other repositories
  // was named from that repository ("README.md"), as if it were the project's own.
  const rel = abs === ROOT || abs.startsWith(ROOT + sep) ? inRel : abs;
  if (typeof content !== "string") fail("give the file's content");
  let st = null;
  try { st = await lstat(abs); } catch { st = null; }
  if (st && st.isSymbolicLink()) {
    let to = "";
    try { to = showPath(await realpath(abs)); } catch { to = ""; }
    fail("Refusing to write " + rel + ": it is a symbolic link. Write to the link's target path instead" + (to ? ": " + to : "") + ".");
  }
  if (await brokenLinkOnTheWay(abs)) fail("Refusing to write " + rel + ": where it leads on disk could not be determined (a link on the way could not be examined, or the links do not resolve).");
  // Named as Grok gave it, as every other write message names it (live, deploy 70: "error: /data/work/…/afolder is a
  // directory" beside "Refusing to write link.txt"; Claude Code echoes the path it was given, always a full one there).
  if (st && st.isDirectory()) fail((rel || abs) + " is a directory, not a file. To create a file inside it, include the file name in path.");
  // (A memory file that starts with front matter gets its `modified` time, as Claude Code stamps one: audit M-f-17.)
  let bytes = Buffer.from(isMemoryPath(abs, process.env.CODER_MEMORY_FILE) ? stampModified(content) : content);
  let oldText = null; // a new file; the text it had, for the chat's view of the change
  if (st && st.isFile()) {
    // (Read only in part or from its start, a notebook never read, changed since read: refused by writeFirst, above.)
    // Its encoding, from its first 8 MB (a character cut at the end of that part is not counted against it).
    let old = await readFile(abs);
    const wasAll = old.length <= WRITE_DIFF_MAX ? old : null;
    if (old.length > UTF8_HEAD) { old = old.subarray(0, UTF8_HEAD); let k = old.length; while (k > 0 && old[k - 1] >= 0x80) k--; old = old.subarray(0, k); }
    // (Not text, Claude Code 2.1.325's three kinds: refused in its words, UTF-16BE and NUL bytes too; round 4.)
    // A FILE THAT IS NOT VALID UTF-8 IS NOT REPLACED (batch 8 W1, 2026-12-09; the reference app's errors page: Write has refused
    // it since v2.1.299, "Nothing was written"), whatever the new text: refused in its words, CC_NOT_UTF8.
    // (One with a byte left over may be replaced whole, "Write can replace it", and stays UTF-16LE.)
    const notText0 = notTextOf(old), notText = notText0 === "utf16odd" ? "" : notText0;
    if (notText === "not_utf8") fail(CC_NOT_UTF8);
    else if (notText) fail(rel + " " + notTextRefused(notText));
    const u = utf16Of(old);
    if (u === "le") bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(content, "utf16le")]);
    if (!u && old[0] === 0xef && old[1] === 0xbb && old[2] === 0xbf && !content.startsWith("\ufeff")) bytes = Buffer.concat([old.subarray(0, 3), bytes]);
    oldText = wasAll ? (u ? fileText(wasAll) : wasAll.toString("utf8")).replace(/^\ufeff/, "") : undefined;
  }
  if (!st) { const at = await fileOnTheWay(abs); if (at) fail(fileInTheWay(rel, at)); }
  await mkdir(dirname(abs), { recursive: true });
  await writeOver(abs, bytes, rel, "write"); // a read-only file too, as edit (audit M-r2-39)
  await remember(abs, bytes);
  const memSaid = isMemoryIndex(abs) ? memoryNote(bytes) : "";
  // THE FILE'S LANGUAGE SERVER IS TOLD (coder-lsp.mjs syncAfterWrite; the owner, 2026-11-14: "start fixing and filling in gaps
  // on those tools"; Claude Code: "each time Claude edits or writes a file the server handles, Claude gets the errors and
  // warnings the server reports"), when Coder's app asks (`check`): its new text goes to the chat's keeper, without waiting
  // for the report, as Claude Code's Write sends it; Coder's loop takes what the servers report at its next step.
  if (check) await lspAfterWrite(abs, content.replace(/^\ufeff/, ""));
  const text = (st ? "The file " + rel + " has been updated successfully." : "File created successfully at: " + rel) + WRITE_FRESH + (memSaid ? "\n" + memSaid : "") + namesNote;
  // (Its result object for the PostToolUse hooks, when Coder's loop asks: Claude Code's Write output, { type, filePath, content,
  // structuredPatch, originalFile }; the text it had, and the diff, left out past FACTS_TEXT_MAX, as Claude Code's "too large
  // to include". 2026-11-14.)
  const facts = args && args.facts === true;
  const got = {};
  const change = show_change === true || facts ? await writeChange(oldText, content.replace(/^\ufeff/, ""), got).catch(() => null) : null;
  const answer = show_change === true && change ? WRITE_MARK + JSON.stringify({ text, change }) : text;
  if (!facts) return answer;
  const before = typeof oldText === "string" && oldText.length <= FACTS_TEXT_MAX ? oldText : null;
  const gitDiff = await gitDiffOf(abs, !st, st && before !== null && Array.isArray(got.hunks) ? got.hunks : content.split("\n").length ? [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: content.replace(/\n$/, "").split("\n").length, lines: content.replace(/\n$/, "").split("\n").map((l) => "+" + l) }] : []).catch(() => null);
  // (userModified, as Edit's facts have it: batch 8 W2, the reference app's Write output has the optional field. Coder
  // writes what the model gave, so it is false.)
  return { text: answer, facts: { type: st ? "update" : "create", filePath: abs, content, structuredPatch: st && before !== null && Array.isArray(got.hunks) ? got.hunks : [], originalFile: st ? before : null, userModified: false, ...(gitDiff ? { gitDiff } : {}) } };
}
/** A write's or an edit's new text to its language server (coder-lsp.mjs): never costs the write. */
async function lspAfterWrite(abs, text) {
  try { const { syncAfterWrite } = await import("./coder-lsp.mjs"); return await syncAfterWrite({ abs, text }, { root: ROOT }); } catch { return false; }
}

/**
 * EDIT, AS CLAUDE CODE'S EDIT (tool 3; the owner, 2026-11-09: "Notebook for later, but yea do this"; its docs read whole,
 * and its own Edit tried 33 ways, side by side with this one, docs/tool-by-tool.md):
 * - the exact text (`old_string`) swapped for the new (`new_string`): once, or everywhere with `replace_all`;
 * - in the file's own line endings: a CRLF file matched with plain line breaks, and written back with the ending most of
 *   its lines have (Claude Code's: a file mostly CRLF came back all CRLF, one mostly LF all LF);
 * - curly quotes matched by straight ones, the new text's quotes then made curly where the matched text had curly ones,
 *   of that kind only ("Fixed Edit tool silently corrupting Unicode curly quotes");
 * - `\uXXXX` written out in the old text taken for its character (not after another backslash);
 * - a file changed on disk since Coder last read it: edited when the old text is there once, with Claude Code's note that
 *   it holds other changes; refused ("modified since read") when it is not there once;
 * - not text (not valid UTF-8, NUL bytes in its first 8,000, UTF-16BE): refused, nothing written; UTF-16LE behind its
 *   byte-order mark edited as UTF-16LE; a UTF-8 mark kept;
 * - a link: refused, naming its target; links that loop or lead nowhere: refused; a notebook: refused (its own tool is
 *   for later, the owner: "Notebook for later");
 * - no old text: a new file made, with its folders; one that already has text: "Cannot create new file - file already exists.";
 * - Claude Code's own words for each answer; `old_str` and `new_str` taken for its inputs, and `replace_all` given as text.
 */
export const EDIT_NOT_FOUND = "String to replace not found in file.";
export const EDIT_SAME = "No changes to make: old_string and new_string are exactly the same.";
export const EDIT_EXISTS = "Cannot create new file - file already exists.";
export const EDIT_OTHER_CHANGES = " (note: the file had been modified on disk since you last read it — the edit applied cleanly, but the file contains other changes not in your context. Read it before edits that depend on surrounding content.)";
// (Claude Code 2.1.330's words since its notebook tool came, batch 5: "File is a Jupyter Notebook. Use the NotebookEdit to edit this file.")
export const EDIT_NOTEBOOK = "File is a Jupyter Notebook. Use the notebook_edit to edit this file.";
const editMany = (n) => "Found " + n + " matches of the string to replace, but replace_all is false. To replace all occurrences, set replace_all to true. To replace only one occurrence, please provide more context to uniquely identify the instance.";
/** The old text, said back after a refusal (as Claude Code's "String: …"), up to 4,000 characters. */
const saidBack = (x) => "\nString: " + (x.length > 4000 ? x.slice(0, 4000) + "…" : x);
const CURLY = { "“": '"', "”": '"', "‘": "'", "’": "'" };
const straighten = (x) => x.replace(/[“”‘’]/g, (q) => CURLY[q]);
/** The new text's straight quotes made curly, of the kinds the matched text had curly: opening after a space or a bracket. */
export function curlify(x, doubles, singles) {
  let out = "";
  for (let i = 0; i < x.length; i++) {
    const c = x[i], prev = i ? x[i - 1] : "", next = x[i + 1] || "";
    const opens = !prev || /[\s([{–—]/.test(prev);
    if (c === '"' && doubles) out += opens ? "“" : "”";
    else if (c === "'" && singles) out += /[\p{L}\p{N}]/u.test(prev) && /[\p{L}\p{N}]/u.test(next) ? "’" : opens ? "‘" : "’";
    else out += c;
  }
  return out;
}
const ESCAPED = /(?<!\\)\\u([0-9a-fA-F]{4})/g;
/** `\uXXXX` written out, taken for its character; one after another backslash (an escaped backslash) stays text. */
const unescapeU = (x) => x.replace(ESCAPED, (_, h) => String.fromCharCode(parseInt(h, 16)));
/** Where `needle` starts in `hay`, each time, not overlapping. */
function positions(hay, needle) {
  const at = [];
  if (!needle) return at;
  for (let k = hay.indexOf(needle); k !== -1; k = hay.indexOf(needle, k + needle.length)) at.push(k);
  return at;
}
/** The line ending most of a text's lines have. */
function eolOf(x) { const crlf = (x.match(/\r\n/g) || []).length; return crlf > (x.match(/\n/g) || []).length - crlf ? "\r\n" : "\n"; }
/** A file's text as edit takes it: its encoding (UTF-16LE behind its mark, else UTF-8), a UTF-8 mark kept apart, its line ending, and its body with plain line breaks. */
function editBody(buf) {
  const u = utf16Of(buf);
  const raw = u ? fileText(buf) : buf.toString("utf8");
  const bom = !u && raw.startsWith("\ufeff");
  const text = bom ? raw.slice(1) : raw;
  return { u, bom, text, eol: eolOf(text), body: text.replace(/\r\n/g, "\n") };
}
/**
 * AN EDIT IN A FILE WITH BOTH LINE ENDINGS (2026-12-22; Claude Code 2.1.355, tried side by side): every line not touched keeps its
 * own, a changed line keeps the one it had, and a line put in takes that of the line before it (or of the line it was put in).
 * Before, every line of the file was rewritten in the ending most of them had, so a one-word edit changed the whole file.
 * `at`: where the old text is in `body`, whose line breaks are plain; `lens`: how long it is, and `news` the new text, once for all or one for each. → the file's new text, its endings in place.
 */
export function mixedEdit(text, body, at, lens, news) {
  const ends = text.match(/\r\n|\n/g) || [], usual = eolOf(text);
  let k = 0;
  const same = (x) => x.replace(/\n/g, () => ends[k++] ?? usual);
  const out = [];
  let from = 0;
  for (const [i, p] of at.entries()) {
    const len = Array.isArray(lens) ? lens[i] : lens, newN = Array.isArray(news) ? news[i] : news;
    out.push(same(body.slice(from, p)));
    const old = body.slice(p, p + len).split("\n"), now = newN.split("\n"), o = old.length - 1, n = now.length - 1;
    let head = 0, tail = 0;
    while (head < o && head < n && old[head] === now[head]) head++;
    while (tail < Math.min(o, n) - head && old[o - tail] === now[n - tail]) tail++;
    // (The endings of its breaks: those of the lines before and after what changed, as they were; between them, the replaced
    // lines' own, then the last one's again.)
    const mine = [];
    for (let b = 0; b < n; b++) mine.push(b < head ? ends[k + b] : b >= n - tail ? ends[k + o - (n - b)] : b < o - tail ? ends[k + b] : mine[b - 1] ?? ends[k + o] ?? ends[k - 1] ?? usual);
    let b = 0;
    out.push(newN.replace(/\n/g, () => mine[b++] ?? usual));
    k += o; from = p + len;
  }
  out.push(same(body.slice(from)));
  return out.join("");
}
/**
 * WHERE EDIT'S OLD TEXT IS IN A BODY (not empty): exactly; else with curly quotes for straight ones; else with `\uXXXX` written
 * out taken for its character. → { at, oldN, newN, len }: the places, and the old and new text as they will be swapped.
 */
function editMatch(body, old_string, new_string) {
  let oldN = old_string.replace(/\r\n/g, "\n"), newN = new_string.replace(/\r\n/g, "\n");
  let at = positions(body, oldN), len = oldN.length;
  // Curly quotes in the file, straight ones typed: the same text (one character each way, so places line up).
  const viaQuotes = (o) => { const q = positions(straighten(body), straighten(o)); return q.length ? q : null; };
  let curled = false;
  if (!at.length) { const q = viaQuotes(oldN); if (q) { at = q; curled = true; } }
  // `é` typed for "é".
  if (!at.length && ESCAPED.test(oldN)) {
    ESCAPED.lastIndex = 0;
    const plain = unescapeU(oldN);
    let q = positions(body, plain);
    if (!q.length) { q = viaQuotes(plain) || []; curled = q.length > 0; }
    if (q.length) { at = q; oldN = plain; len = plain.length; newN = unescapeU(newN); }
  }
  ESCAPED.lastIndex = 0;
  if (curled) { const seenText = body.slice(at[0], at[0] + len); newN = curlify(newN, /[“”]/.test(seenText), /[‘’]/.test(seenText)); }
  return { at, oldN, newN, len };
}
/**
 * WHAT EACH PLACE OF AN EDIT GETS: the new text without the spaces and tabs that would end a line of the file as saved (newTextFor's
 * rule). Its last spaces stay where other text follows them on the line ("const " for "q" in "qrest" gives "const rest"), each
 * place on its own; Claude Code leaves them out there too ("constrest"), which can break code (a deliberate difference, 2026-12-22).
 * Spaces the file already has are never touched. → { texts, lens }: for each place, its new text and how much of the body it takes.
 */
function editTexts(path, body, at, len, newN) {
  const lines = newN.split("\n");
  let keep = newN, trim = newN;
  if (!isMarkdown(path)) {
    const last = lines.pop(), before = lines.map((l) => trimLine(l) + "\n").join("");
    keep = before + last; trim = before + trimLine(last);
  }
  const texts = new Array(at.length).fill(keep);
  if (keep !== trim) {
    // (From the last place back: spaces with only spaces up to the next place end the line when that one's first line is empty and ends there.)
    const blank = !keep.includes("\n") && trim === "", opens = keep.includes("\n") && keep[0] === "\n";
    let endsLine = false;
    for (let i = at.length - 1; i >= 0; i--) {
      const stop = i + 1 < at.length ? at[i + 1] : body.length;
      let k = at[i] + len;
      while (k < stop && isSpace(body[k])) k++;
      endsLine = k < stop ? body[k] === "\n" : i + 1 === at.length ? true : opens || (blank && endsLine);
      if (endsLine) texts[i] = trim;
    }
  }
  return { texts, lens: takenLengths(body, at, len, texts) };
}
/**
 * A LINE AN EDIT EMPTIES GOES WITH ITS LINE BREAK (2026-12-22; Claude Code 2.1.355, tried side by side): with an empty new text,
 * the break after old text that was all its line had is taken out too, so no blank line is left. Only then: Claude Code also takes
 * the break after old text at the end of a line that keeps other text, which joins the next line to it, and with replace_all it
 * then leaves the places not at a line's end; here a line that keeps text keeps its break, and every place is replaced.
 * → how much of the body each place in `at` takes.
 */
function takenLengths(body, at, len, texts) {
  return at.map((p, i) => {
    const end = p + len;
    if (texts[i] !== "" || body[end] !== "\n" || body[end - 1] === "\n") return len;
    // (Places side by side on a line empty it together: "xx" with replace_all of "x".)
    let first = i;
    while (first > 0 && texts[first - 1] === "" && at[first - 1] + len === at[first]) first--;
    return at[first] === 0 || body[at[first] - 1] === "\n" ? len + 1 : len;
  });
}
/**
 * THE LINES AROUND AN EDIT OF A FILE THIS CHAT NEVER READ (2026-12-22; Claude Code 2.1.355's words and layout, tried side by side):
 * the file's first 3 lines and 3 either side of each place, numbered as read numbers them; "[your edit]" for lines all of the new
 * text, "..." for others left out; a line past 200 characters cut; at most 30 lines. `body`: the text as saved, plain line breaks;
 * `places`: { s, e, was, now, whole } for each: where the new text is in it, the old text, the new, and whether whole lines went.
 * → the note, or "" when there is nothing more to show.
 */
export function unseenLines(body, places) {
  const lines = body.split("\n"), starts = [];
  let at = 0;
  for (const l of lines) { starts.push(at); at += l.length + 1; }
  if (lines.length && lines[lines.length - 1] === "") { lines.pop(); starts.pop(); }
  const lineOf = (x) => { let lo = 0, hi = starts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (starts[m] <= x) lo = m + 1; else hi = m; } return Math.max(0, lo - 1); };
  const show = new Set([0, 1, 2]), own = new Set();
  const around = (from, to) => { for (let k = from; k <= to; k++) show.add(k); };
  for (const { s, e, was, now, whole } of places) {
    if (s >= body.length && s === e) { around(lines.length - 3, lines.length - 1); continue; }
    let a = lineOf(s), b = e > s && body[e - 1] === "\n" ? lineOf(e - 1) : lineOf(e);
    if (e === s && whole) { around(a - 3, a + 2); continue; }
    // (Lines the old and the new text both begin or end with did not change.)
    const o = was.split("\n"), n = now.split("\n");
    let head = 0, tail = 0;
    const most = Math.min(o.length, n.length) - 1;
    while (head < most && o[head] === n[head]) head++;
    while (tail < most - head && o[o.length - 1 - tail] === n[n.length - 1 - tail]) tail++;
    if (tail && n[n.length - 1] === "") tail--;
    a += head; b = Math.max(a, b - tail);
    for (let k = a; k <= b; k++) if (starts[k] >= s && starts[k] + lines[k].length <= e) own.add(k); else show.add(k);
    around(a - 3, a - 1); around(b + 1, b + 3);
  }
  const rows = [...show].filter((k) => k >= 0 && k < lines.length && !own.has(k)).sort((x, y) => x - y);
  if (!rows.length) return "";
  const out = [];
  let last = -1, shown = 0;
  for (const k of rows) {
    if (shown === 30) { out.push("..."); break; }
    if (k > last + 1) { let mine = false; for (let j = last + 1; j < k && !mine; j++) mine = own.has(j); out.push(mine ? "[your edit]" : "..."); }
    const l = lines[k];
    out.push((k + 1) + "\t" + (l.length > 200 ? l.slice(0, 200) + "… [+" + (l.length - 200) + " chars]" : l));
    last = k; shown++;
  }
  return "\n\nYou may not have seen this part of the file. Its first lines and the lines around your edit:\n" + out.join("\n");
}
/**
 * NEVER READ, WRITTEN OR EDITED IN THIS CHAT (`seen` null, where the chat follows files): edit refuses it (Claude Code's
 * read-first rule). Not for Coder's memory files. (A file past READ_WHOLE_MAX was let through
 * from when none was noted; its reads have been since 2026-11, so it counts too. 2026-12-22.)
 */
const neverRead = (seen, abs) => seen === null && !(process.env.CODER_MEMORY_FILE && isMemoryPath(abs, process.env.CODER_MEMORY_FILE));
/** Changed on disk since Coder read it (or a command changed it and its note has not shown that yet). */
const changedSince = (seen, st, buf) => !!seen && (seen.stale === true || ((st.mtimeMs !== seen.mtime || st.size !== seen.size) && (st.size !== seen.size || st.size > READ_WHOLE_MAX || fingerprint(buf) !== seen.hash)));
/**
 * EDIT'S CHECKS ON THE MACHINE BEFORE ITS HOOKS (fileInputProblem; round 6), in Claude Code 2.1.325's order (its Edit's
 * validateInput): too big ("File is too large to edit …", its words); a folder; missing (with old text to find); with no old
 * text, a file that has text ("Cannot create new file - file already exists."); a notebook; changed since it was read, where
 * the edit no longer applies; not text; the old text not found; found more than once without replace_all. Each in the words
 * edit's run gives it. A link, or a path refused after the hooks (outside the project, .git), is left to the run.
 * → { buf } when it read the file (for the run, so it is read once), else null.
 */
async function editFirst(a, { guard = false } = {}) {
  const path = typeof a.path === "string" ? a.path : a.file_path;
  const old_string = typeof a.old_string === "string" ? a.old_string : a.old_str;
  const new_string = typeof a.new_string === "string" ? a.new_string : a.new_str;
  if (typeof old_string !== "string" || typeof new_string !== "string") return null;
  const all = a.replace_all === true || (typeof a.replace_all === "string" && a.replace_all.trim().toLowerCase() === "true");
  let where;
  try { where = await inside(path, { tool: "edit" }); } catch (e) { if (e instanceof ToolError) return null; throw e; }
  const abs = where.abs, rel = abs === ROOT || abs.startsWith(ROOT + sep) ? where.rel : abs;
  let st = null;
  try { st = await lstat(abs); } catch { st = null; }
  if ((st && st.isSymbolicLink()) || (await brokenLinkOnTheWay(abs))) return null;
  if (!st) { if (old_string !== "") fail(shownChars(editMissing() + (await didYouMean(abs)))); newNameProblem(path); return null; }
  if (st.size > EDIT_MAX_BYTES) fail(editTooBig(st.size));
  if (st.isDirectory()) fail(folderError(abs));
  // (A pipe, a device or a socket: refused in Claude Code 2.1.325's words, so an edit never waits on one. Round 6's follow-up.)
  if (!st.isFile()) fail(rel + " " + NOT_REGULAR + " Edit only changes regular files.");
  const buf = await readFile(abs);
  const notText = notTextOf(buf);
  const { body } = editBody(buf);
  if (old_string === "") { if (notText || body.trim() !== "") fail(EDIT_EXISTS); return { buf }; }
  if (extname(abs).toLowerCase() === ".ipynb") fail(EDIT_NOTEBOOK);
  const seen = await seenEntry(abs);
  // (Not read in this chat, or only part of it, where reading it would need a card or be refused, `guard`: Claude Code 2.1.325's
  // read-first rule, in its words, which it waives for newer models only where the file could be read without asking. Round
  // 6's follow-up.)
  if (guard && (!seen || seen.partial)) fail(EDIT_NOT_READ);
  const changed = changedSince(seen, st, buf);
  const { at, newN, len } = editMatch(body, old_string, new_string);
  const applies = at.length === 1 || (all && at.length > 0);
  if (changed && !applies) fail(WRITE_CHANGED + ".");
  if (notText) fail(textRefusal(rel, notText));
  if (!at.length) fail(EDIT_NOT_FOUND + saidBack(old_string));
  if (!applies) fail(editMany(at.length) + saidBack(old_string));
  // AN EDIT THAT WOULD GO THROUGH, OF A FILE THIS CHAT NEVER READ, WROTE OR EDITED (`seen` null): refused in Claude Code's
  // words wherever it is, the project, the scratch folder or /tmp (live test of the parameters tab, 2026-11-24: an edit of a
  // never-read /tmp/coder-scratch/pp/f.txt went through, since only `guard` refused). The other refusals keep their words.
  if (neverRead(seen, abs)) fail(EDIT_NOT_READ);
  const { texts, lens } = editTexts(abs, body, at, len, newN);
  // (Nothing but spaces at line ends would be added, and they are left out: nothing to change.)
  if (texts.every((x, i) => x !== newN && x === body.slice(at[i], at[i] + lens[i]))) fail(EDIT_SAME);
  // (A Claude Code settings file left invalid by the edit, when it was valid before: Claude Code 2.1.325's check, its last
  // before the edit. Round 6's follow-up: settingsProblem.)
  if (settingsFile(abs)) {
    let after = body;
    for (let i = at.length - 1; i >= 0; i--) after = after.slice(0, at[i]) + texts[i] + after.slice(at[i] + lens[i]);
    // (All of it, its schema too, not its first 600 characters: errorLine's `whole`.)
    if (!settingsProblem(body) && settingsProblem(after)) throw Object.assign(new ToolError(SETTINGS_INVALID(settingsProblem(after))), { whole: true });
  }
  return { buf };
}
/** The places of an edit once a memory file's `modified` line was put in or changed above them. */
function moved(plain, out, places) {
  if (plain === out) return places;
  let same = 0;
  const most = Math.min(plain.length, out.length);
  while (same < most && plain[plain.length - 1 - same] === out[out.length - 1 - same]) same++;
  const by = out.length - plain.length;
  return places.map((x) => x.s >= plain.length - same ? { ...x, s: x.s + by, e: x.e + by } : x);
}
export async function toolEdit(args) {
  const a = args && typeof args === "object" ? args : {};
  const path = typeof a.path === "string" ? a.path : a.file_path;
  // Claude Code's Edit takes `old_str` and `new_str` for its inputs, without a word (tried, 2026-11-09).
  const old_string = typeof a.old_string === "string" ? a.old_string : a.old_str;
  const new_string = typeof a.new_string === "string" ? a.new_string : a.new_str;
  // `replace_all` as the text "true" or "false" is read as yes or no (Claude Code: "Fixed intermittent 'expected boolean,
  // received string' validation errors on Edit"); Coder took any text, "false" too, for yes and replaced them all.
  const all = a.replace_all === true || (typeof a.replace_all === "string" && a.replace_all.trim().toLowerCase() === "true");
  const show_change = a.show_change === true, check = a.check === true || a.check === "sync" ? a.check : false;
  // (Claude Code's checks before its hooks first, in its order, as Coder's loop made them already: fileInputProblem.)
  { const first = fileInputProblem("edit", a); if (first) fail(first); }
  const held = await editFirst(a);
  const { abs, rel: inRel } = await inside(path, { tool: "edit" });
  // Named in full outside the project's own folder, as write's answers (Claude Code 2.1.304).
  const rel = abs === ROOT || abs.startsWith(ROOT + sep) ? inRel : abs;
  if (typeof old_string !== "string") fail("give old_string: the exact text to replace");
  if (typeof new_string !== "string") fail("give new_string");
  if (old_string === new_string) fail(EDIT_SAME);
  let st = null;
  try { st = await lstat(abs); } catch { st = null; }
  // A LINK, AS FOR WRITE: refused, naming the file it leads to (Claude Code's Edit, tried: "Refusing to write …: it is a
  // symbolic link. Write to the link's target path instead: …"). Coder's edit changed the file behind it, silently.
  if (st && st.isSymbolicLink()) {
    let to = "";
    try { to = showPath(await realpath(abs)); } catch { to = ""; }
    fail("Refusing to write " + rel + ": it is a symbolic link. Write to the link's target path instead" + (to ? ": " + to : "") + ".");
  }
  if (await brokenLinkOnTheWay(abs)) fail("Refusing to write " + rel + ": where it leads on disk could not be determined (a link on the way could not be examined, or the links do not resolve).");
  if (extname(abs).toLowerCase() === ".ipynb" && !(st && st.isDirectory())) fail(EDIT_NOTEBOOK);
  if (!st) {
    if (old_string !== "") fail(editMissing());
    // NO OLD TEXT, NO FILE: made, with the folders it is in (Claude Code's Edit, tried: "newdir/deeper/made.txt" made).
    const made = Buffer.from(isMemoryPath(abs, process.env.CODER_MEMORY_FILE) ? stampModified(new_string) : new_string);
    { const at = await fileOnTheWay(abs); if (at) fail(fileInTheWay(rel, at)); }
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, made);
    await remember(abs, made);
    return editAnswer({ rel, abs, said: "The file " + rel + " has been updated successfully." + WRITE_FRESH, before: null, after: new_string, show_change, check, bytes: made, facts: a.facts === true ? { oldString: old_string, newString: new_string, replaceAll: all } : null });
  }
  if (st.isDirectory()) fail(folderError(abs));
  if (st.size > EDIT_MAX_BYTES) fail(editTooBig(st.size));
  // (Read once: editFirst read it for its checks.)
  const buf = held && held.buf ? held.buf : await readFile(abs);
  // NOT TEXT (an old encoding, binary, NUL bytes, UTF-16 big-endian: notTextOf): nothing written, as Claude Code's Edit, in
  // Claude Code 2.1.325's words, its one text for Write and Edit (notTextRefused); with no old text, "Cannot create new file
  // - file already exists." first, as there. Coder's edit wrote one back with every such letter lost ("café" became "caf�"),
  // refused NUL bytes in its own words, and edited UTF-16BE (round 4).
  const notText = notTextOf(buf);
  if (notText) fail(old_string === "" ? EDIT_EXISTS : textRefusal(rel, notText));
  const { u, bom, text, eol, body } = editBody(buf);
  // WHAT CODER KNEW OF IT: changed on disk since it was read (or a command changed it and its note has not shown that yet).
  const seen = await seenEntry(abs);
  const changed = changedSince(seen, st, buf);
  let at, len, newN;
  if (old_string === "") {
    // NO OLD TEXT, A FILE WITH NONE EITHER: filled (Claude Code's Edit, tried, filled an empty file); one with text refused.
    if (body.trim() !== "") fail(EDIT_EXISTS);
    at = [0]; len = body.length; newN = new_string.replace(/\r\n/g, "\n");
  } else {
    ({ at, len, newN } = editMatch(body, old_string, new_string));
    if (!(at.length === 1 || (all && at.length))) {
      // Changed since read, and the old text not there once: read it again (Claude Code's own words for this).
      if (changed) fail(WRITE_CHANGED + ".");
      if (!at.length) fail(EDIT_NOT_FOUND + saidBack(old_string));
      fail(editMany(at.length) + saidBack(old_string));
    }
    // (Never read, written or edited in this chat: refused in Claude Code's words, wherever the file is. See editFirst.)
    if (neverRead(seen, abs)) fail(EDIT_NOT_READ);
  }
  const parts = [], places = [];
  let from = 0, gone = 0;
  // (Spaces at line ends left out, except in Markdown and with no old text: editTexts.)
  const { texts, lens } = old_string === "" ? { texts: [newN], lens: [len] } : editTexts(abs, body, at, len, newN);
  for (const [i, p] of at.entries()) {
    const now = texts[i];
    parts.push(body.slice(from, p), now); from = p + lens[i];
    const was = body.slice(p, from), s = p - gone;
    places.push({ s, e: s + now.length, was, now, whole: was.endsWith("\n") && (p === 0 || body[p - 1] === "\n") });
    gone += lens[i] - now.length;
  }
  parts.push(body.slice(from));
  const crlf = (text.match(/\r\n/g) || []).length, mixed = crlf > 0 && crlf < (text.match(/\n/g) || []).length && !isMemoryPath(abs, process.env.CODER_MEMORY_FILE);
  const plain = parts.join(""), outBody = isMemoryPath(abs, process.env.CODER_MEMORY_FILE) ? stampModified(plain) : plain;
  const outText = (bom ? "\ufeff" : "") + (mixed ? mixedEdit(text, body, at, lens, texts) : eol === "\r\n" ? outBody.replace(/\n/g, "\r\n") : outBody);
  let bytes;
  if (u === "le") bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(outText, "utf16le")]);
  else bytes = Buffer.from(outText, "utf8");
  await writeOver(abs, bytes, rel);
  await remember(abs, bytes);
  // CLAUDE CODE'S WORDS: "(file state is current …)" only for a file Coder had whole and as it is; its note when the file
  // had other changes.
  const known = !!seen && !changed && !seen.partial && !seen.part && !seen.start;
  const said = "The file " + rel + (all ? " has been updated. All occurrences were successfully replaced." : " has been updated successfully.") + (changed ? EDIT_OTHER_CHANGES : known ? WRITE_FRESH : "") + (seen === null && old_string !== "" ? unseenLines(outBody, moved(plain, outBody, places)) : "");
  return editAnswer({ rel, abs, said, before: text, after: outText.replace(/^\ufeff/, ""), show_change, check, bytes, facts: a.facts === true ? { oldString: old_string, newString: new_string, replaceAll: all } : null });
}
/**
 * NOTEBOOK_EDIT, CLAUDE CODE'S NotebookEdit (batch 5, M-a-07: the owner on 2026-11-09, "Notebook for later, but yea do this";
 * "Go Claude Code way", 2026-11-22): one cell of a Jupyter notebook replaced, inserted or deleted, by its id, with Claude Code
 * 2.1.330's checks and words, from its raw program: its inputs (notebook_path, cell_id, new_source, cell_type, edit_mode); the
 * notebook read in this chat first ("File has not been read yet. Read it first before writing to it."), not changed since, UTF-8
 * text, valid JSON in a notebook's shape; the cell found by its id, or by "cell-N" (N from 0, as read names a cell with no id);
 * a new cell gets an id of 8 characters when the notebook's format has them (4.5 or later); a code cell replaced loses its
 * saved outputs and run number; written with one space of indent, as Jupyter writes it, its byte-order mark, line endings and
 * last newline kept. Its answer is Claude Code's ("Updated cell … with …", "Inserted cell … with …", "Deleted cell …").
 */
export const NB_NOT_NOTEBOOK = "File must be a Jupyter notebook (.ipynb file). For editing other file types, use the edit tool.";
export const NB_TYPE_NEEDED = "Cell type is required when using edit_mode=insert.";
export const NB_MISSING = "Notebook file does not exist.";
export const NB_NOT_JSON = "Notebook is not valid JSON.";
export const NB_BAD_SHAPE = 'Notebook file is not a valid Jupyter notebook (top-level "cells" must be an array of cell objects, each with a string or string-array "source").';
export const NB_NO_ID = "Cell ID must be specified when not inserting a new cell.";
export const NB_ATTACHMENTS = (type) => "Cannot change a " + type + " cell with attachments into a code cell. Code cells cannot have attachments. Remove the attachments first, or insert a new code cell instead.";
export const NB_NOT_FOUND = (id) => 'Cell with ID "' + id + '" not found in notebook.';
export const NB_NO_INDEX = (n) => "Cell with index " + n + " does not exist in notebook.";
export const NB_MODES = Object.freeze(["replace", "insert", "delete"]);
export const NB_TOO_BIG = () => "Edit rejected: the updated notebook would exceed the maximum size this tool can read (" + ccSize(NOTEBOOK_MAX_BYTES) + "). The file was left unchanged.";
/** Its inputs as Grok gave them: Claude Code's names; `path` and `file_path` taken for notebook_path. */
export function notebookInputs(a) {
  const x = a && typeof a === "object" && !Array.isArray(a) ? a : {};
  const path = typeof x.notebook_path === "string" ? x.notebook_path : typeof x.path === "string" ? x.path : typeof x.file_path === "string" ? x.file_path : undefined;
  const cell_id = typeof x.cell_id === "string" && x.cell_id !== "" ? x.cell_id : undefined;
  const given = (v) => v !== undefined && v !== null && v !== "";
  return { path, cell_id, new_source: x.new_source, cell_type: given(x.cell_type) ? x.cell_type : undefined, edit_mode: given(x.edit_mode) ? x.edit_mode : "replace" };
}
/** NotebookEdit's two enums as its schema has them (Claude Code 2.1.330). */
const NB_ENUMS = { cell_type: { type: "string", enum: ["code", "markdown"] }, edit_mode: { type: "string", enum: ["replace", "insert", "delete"] } };
/** "InputValidationError: …" for a cell_type or edit_mode NotebookEdit does not have, in Claude Code's words (its zod issues). */
export function nbSchemaProblem(a) {
  const x = a && typeof a === "object" && !Array.isArray(a) ? a : {};
  const only = {};
  for (const k of Object.keys(NB_ENUMS)) if (x[k] !== undefined && x[k] !== null && x[k] !== "") only[k] = x[k];
  const issues = zodIssues(fromJsonSchema({ type: "object", properties: NB_ENUMS, additionalProperties: false }), only);
  return issues.length ? "InputValidationError: " + failedText("NotebookEdit", issues) : "";
}
const NB_KNOWN = new Set(["notebook_path", "path", "file_path", "new_source", "cell_type", "edit_mode", "description", "show_change", "facts"]);
/** Its own checks before its hooks: the inputs, the path, a notebook's name, a cell type to insert (Claude Code's order). → the refusal, or "". */
export function notebookInputProblem(a) {
  const x = notebookInputs(a);
  if (typeof x.path !== "string" || !x.path.trim()) return "give notebook_path: the notebook's path";
  if (typeof x.new_source !== "string") return "give new_source: the cell's new source (an empty string to delete a cell)";
  // (A cell_type or edit_mode NotebookEdit's schema does not have, refused in Claude Code's words, its schema's: "InputValidationError:"
  // and zod's issues, as Grep's and Glob's are (coder-zod.mjs). Before, Coder's own words: the owner's call O2, 2026-12-21,
  // "Match Claude Code".)
  if ((x.cell_type !== undefined && x.cell_type !== "code" && x.cell_type !== "markdown") || !NB_MODES.includes(x.edit_mode)) return nbSchemaProblem(a);
  // (A cell_id that is not text, 1 for "cell-1": it was dropped without a word, so an insert went in at the top; and an input the
  // tool does not have. Refused as read's, write's and edit's are.)
  const issues = zodIssues(fromJsonSchema({ type: "object", properties: { cell_id: { type: "string" } }, additionalProperties: false }), Object.fromEntries(Object.entries(a).filter(([k, v]) => !NB_KNOWN.has(k) && !(k === "cell_id" && (v === null || v === undefined)))));
  if (issues.length) return "InputValidationError: " + failedText("NotebookEdit", issues);
  const p = pathProblem("notebook_edit", x.path);
  if (p) return p;
  if (extname(toolPath(x.path)).toLowerCase() !== ".ipynb") return NB_NOT_NOTEBOOK;
  if (x.edit_mode === "insert" && !x.cell_type) return NB_TYPE_NEEDED;
  return "";
}
const nbShape = (nb) => { const c = nb && nb.cells; return Array.isArray(c) && !c.some((x) => x === null || typeof x !== "object" || (typeof x.source !== "string" && !(Array.isArray(x.source) && x.source.every((s) => typeof s === "string")))); };
const nbSource = (s) => (Array.isArray(s) ? s.join("") : String(s ?? ""));
/** Where the cell is (its index; for an insert, the index the new cell takes: after it, or first with no id), or a refusal. */
export function nbCellAt(cells, id, mode) {
  const insert = mode === "insert";
  if (!id) return insert ? 0 : { error: NB_NO_ID };
  let at = cells.findIndex((c) => c && c.id === id);
  if (at === -1) {
    const m = /^cell-(\d+)$/.exec(id);
    if (!m) return { error: NB_NOT_FOUND(id) };
    at = parseInt(m[1], 10);
    if (!cells[at]) return { error: NB_NO_INDEX(at) };
  }
  return insert ? at + 1 : at;
}
/** The checks on the machine, before its hooks (and again as it runs): the notebook as it is now. → what the edit needs. */
async function notebookFirst(a) {
  const x = notebookInputs(a);
  const { abs, rel: inRel } = await inside(x.path, { tool: "notebook_edit" });
  const rel = abs === ROOT || abs.startsWith(ROOT + sep) ? inRel : abs;
  let st = null;
  try { st = await lstat(abs); } catch { st = null; }
  if (st && st.isSymbolicLink()) {
    let to = "";
    try { to = showPath(await realpath(abs)); } catch { to = ""; }
    fail("Refusing to write " + rel + ": it is a symbolic link. Write to the link's target path instead" + (to ? ": " + to : "") + ".");
  }
  if (await brokenLinkOnTheWay(abs)) fail("Refusing to write " + rel + ": where it leads on disk could not be determined (a link on the way could not be examined, or the links do not resolve).");
  // (A NOTEBOOK THAT ISN'T THERE is told so before the read-first rule, as Claude Code's NotebookEdit checks it in its
  // validateInput: "Notebook file does not exist." Live test 2026-12-17: a missing notebook said "File has not been read yet".)
  if (!st) fail(NB_MISSING);
  const seen = await seenEntry(abs);
  if (!seen || seen.partial) fail(EDIT_NOT_READ);
  if (st.isDirectory()) fail(folderError(abs));
  if (!st.isFile()) fail(rel + " " + NOT_REGULAR + " notebook_edit only changes regular files.");
  if (st.size > NOTEBOOK_MAX_BYTES) fail(rel + " is " + kb(st.size) + ", over the " + ccSize(NOTEBOOK_MAX_BYTES) + " a notebook may be: change it with a short python3 script that loads it with the json module");
  const buf = await readFile(abs);
  if (changedSince(seen, st, buf)) fail(WRITE_CHANGED + ".");
  // (UTF-8 only: Claude Code's NotebookEdit "refuses a notebook file that doesn't decode as UTF-8", UTF-16 too.)
  const notText = notTextOf(buf) || (buf[0] === 0xff && buf[1] === 0xfe ? "not_utf8" : "");
  if (notText) fail(textRefusal(rel, notText));
  const text = buf.toString("utf8");
  let nb = null;
  try { nb = JSON.parse(text.replace(/^﻿/, "")); } catch { fail(NB_NOT_JSON); }
  if (!nbShape(nb)) fail(NB_BAD_SHAPE);
  const at = nbCellAt(nb.cells, x.cell_id, x.edit_mode);
  if (typeof at !== "number") fail(at.error);
  return { ...x, abs, rel, text, nb, at };
}
export async function toolNotebookEdit(args) {
  const a = args && typeof args === "object" ? args : {};
  { const first = notebookInputProblem(a); if (first) fail(first); }
  const { abs, rel, text, nb, at, cell_id, new_source, cell_type, edit_mode } = await notebookFirst(a);
  const language = (nb.metadata && nb.metadata.language_info && nb.metadata.language_info.name) || "python";
  // A NEW CELL'S ID: 8 characters, where the notebook's format has ids (nbformat 4.5 or later), as Claude Code makes one.
  const newId = edit_mode === "insert" ? (nb.nbformat > 4 || (nb.nbformat === 4 && nb.nbformat_minor >= 5) ? randomUUID().slice(0, 8) : undefined) : cell_id;
  let oldSource, typeNow = cell_type || "code";
  if (edit_mode === "delete") {
    oldSource = nbSource(nb.cells[at].source); typeNow = nb.cells[at].cell_type || "code";
    nb.cells.splice(at, 1);
  } else if (edit_mode === "insert") {
    nb.cells.splice(at, 0, cell_type === "markdown" ? { cell_type: "markdown", id: newId, source: new_source, metadata: {} } : { cell_type: "code", id: newId, source: new_source, metadata: {}, execution_count: null, outputs: [] });
  } else {
    const c = nb.cells[at];
    // (A cell with attachments cannot become a code cell: code cells have no attachments in the notebook format, so the
    // notebook would be invalid. Claude Code refuses this too, changelog: "turning a cell with attachments into code is now
    // refused". 2026-12-09.)
    if (cell_type === "code" && c.cell_type !== "code" && c.attachments && typeof c.attachments === "object" && Object.keys(c.attachments).length) fail(NB_ATTACHMENTS(c.cell_type || "markdown"));
    oldSource = nbSource(c.source);
    c.source = new_source;
    // (Its saved outputs and run number cleared: Claude Code's "When NotebookEdit replaces a code cell, its execution count and
    // saved outputs are cleared.")
    if (c.cell_type === "code") { c.execution_count = null; c.outputs = []; }
    if (cell_type && cell_type !== c.cell_type) {
      // (The fields the new type needs, and none it may not have, so the notebook stays valid: changelog 1326's fix.)
      c.cell_type = cell_type;
      if (cell_type === "code") { delete c.attachments; c.execution_count = null; c.outputs = []; }
      else { delete c.execution_count; delete c.outputs; }
    }
    typeNow = c.cell_type || "code";
  }
  let out = (text.startsWith("﻿") ? "﻿" : "") + JSON.stringify(nb, null, 1) + (text.endsWith("\n") ? "\n" : "");
  if (/\r\n/.test(text)) out = out.replace(/\r?\n/g, "\r\n");
  const bytes = Buffer.from(out, "utf8");
  if (bytes.length > NOTEBOOK_MAX_BYTES) fail(NB_TOO_BIG());
  await writeOver(abs, bytes, rel, "notebook_edit");
  // (The notebook as written counts as read: the next edit of it needs no new read, as Claude Code keeps its read state.)
  await remember(abs, bytes);
  const said = edit_mode === "delete" ? "Deleted cell " + cell_id : edit_mode === "insert" ? "Inserted " + (newId ? "cell " + newId : "a new cell") + " with " + new_source : "Updated cell " + cell_id + " with " + new_source;
  // (The cell's own lines for the step's change, as Claude Code's cell-relative diff: the notebook's JSON is not shown.)
  // (An insert changes a notebook that was there: its change is an "update" whose lines are all added, never a "create",
  // which the chat's files card counts as a new file. Live test 2026-12-17: an insert said "Created 1 file".)
  const change = a.show_change === true ? await writeChange(oldSource === undefined ? "" : oldSource, edit_mode === "delete" ? "" : new_source).catch(() => null) : null;
  const answer = change ? WRITE_MARK + JSON.stringify({ text: said, change }) : said;
  if (a.facts !== true) return answer;
  // (Its result object for the PostToolUse hooks: Claude Code's NotebookEdit output.)
  const small = (s) => (typeof s === "string" && s.length <= FACTS_TEXT_MAX ? s : "");
  return { text: answer, facts: { new_source, ...(oldSource !== undefined ? { old_source: oldSource } : {}), ...(newId ? { cell_id: newId } : {}), cell_type: typeNow, language, edit_mode, error: "", notebook_path: abs, original_file: small(text), updated_file: small(out) } };
}
/**
 * A READ-ONLY FILE IS CHANGED ALL THE SAME, AND STAYS READ-ONLY (the owner, 2026-11-09: "Ok yea fix that"; Claude Code's
 * docs: its Perforce mode makes Edit "fail on read-only files with a `p4 edit` hint instead of silently overwriting
 * them", so without it, it overwrites them; tried as root, the file stayed read-only). Coder's edit stopped at "EACCES:
 * permission denied". Its owner may make it writable for the moment; a file of another user's stays as it is.
 */
async function writeOver(abs, bytes, rel, tool = "edit") {
  try { await saveWhole(abs, bytes); return; } catch (e) {
    if (!e || (e.code !== "EACCES" && e.code !== "EPERM")) throw e;
    let mode;
    try { mode = (await stat(abs)).mode & 0o7777; } catch { throw e; }
    if (mode & 0o200) throw e; // writable by its owner already: something else stops it
    try { await chmod(abs, mode | 0o200); } catch { fail(rel + " is read-only, and it belongs to another user, so " + tool + " cannot change it: change it with a command, or ask the owner."); }
    try { await saveWhole(abs, bytes); } finally { await chmod(abs, mode).catch(() => {}); }
  }
}
/**
 * A SAVE THAT NEVER LEAVES THE FILE EMPTY OR CUT OFF (2026-11-20, audit M-r2-05; Claude Code's changelog: "Fixed … edited
 * files ending up empty or cut off when the disk fills during a save"). The new bytes go to a temporary file in the same
 * folder, with the old file's mode and owner, flushed to disk, then renamed over the file (a link is followed, not
 * replaced). Where no rename is possible (a folder Coder cannot add files to, a file mounted on its own), the file is
 * written in place, and if that write fails part way the old bytes are put back. `io` swaps the file calls, for tests.
 */
export async function saveWhole(abs, bytes, io = {}) {
  const fs = { writeFile, rename, unlink, readFile, stat, chmod, chown, ...io };
  let real = abs;
  try { real = await realpath(abs); } catch { real = abs; }
  let st = null;
  try { st = await fs.stat(real); } catch { st = null; }
  const tmp = join(dirname(real), "." + basename(real) + "." + process.pid + "." + randomBytes(4).toString("hex") + ".tmp");
  let made = false;
  // (Another user's file, when Coder is not admin: a rename would make it Coder's, so it is written in place.)
  const uid = typeof process.getuid === "function" ? process.getuid() : 0;
  if (!st || uid === 0 || st.uid === uid) try {
    const fh = await openFile(tmp, "wx", st ? st.mode & 0o7777 : 0o666);
    made = true;
    try { await fs.writeFile(fh, bytes); await fh.sync(); } finally { await fh.close(); }
    if (st) { await fs.chmod(tmp, st.mode & 0o7777).catch(() => {}); await fs.chown(tmp, st.uid, st.gid).catch(() => {}); }
    await fs.rename(tmp, real);
    made = false;
    return;
  } catch (e) {
    if (made) await fs.unlink(tmp).catch(() => {});
    if (e && e.code === "ENOSPC" || e && e.code === "EDQUOT") { throw e; } // the old file is untouched
    if (st && !st.isFile()) throw e;
  }
  // IN PLACE, KEEPING THE OLD BYTES TO PUT BACK.
  const old = st ? await fs.readFile(real) : null;
  try { await fs.writeFile(real, bytes); } catch (e) {
    if (old) { try { await writeFile(real, old); } catch { /* nothing more can be done */ } }
    else await fs.unlink(real).catch(() => {});
    throw e;
  }
}
/** Edit's answer, as write's: its memory note, the file's new text for its language server (`check`), and the change (`show_change`). */
async function editAnswer({ rel, abs, said, before, after, show_change, check, bytes, facts = null }) {
  const memSaid = isMemoryIndex(abs) ? memoryNote(bytes) : "";
  // (The file's language server told, as after a write: lspAfterWrite.)
  if (check) await lspAfterWrite(abs, after);
  const text = said + (memSaid ? "\n" + memSaid : "");
  const got = {};
  const change = show_change === true || facts ? await writeChange(before, after, got).catch(() => null) : null;
  const answer = show_change === true && change ? WRITE_MARK + JSON.stringify({ text, change }) : text;
  // (Its result object for the PostToolUse hooks, when Coder's loop asks: Claude Code's Edit output, { filePath, oldString,
  // newString, originalFile, structuredPatch, userModified, replaceAll }. 2026-11-14.)
  if (!facts) return answer;
  const was = typeof before === "string" && before.length <= FACTS_TEXT_MAX ? before : null;
  const gitDiff = await gitDiffOf(abs, false, Array.isArray(got.hunks) ? got.hunks : []).catch(() => null);
  return { text: answer, facts: { filePath: abs, oldString: facts.oldString, newString: facts.newString, originalFile: was, structuredPatch: was !== null && Array.isArray(got.hunks) ? got.hunks : [], userModified: false, replaceAll: facts.replaceAll === true, ...(gitDiff ? { gitDiff } : {}) } };
}

/**
 * GREP AND GLOB, CLAUDE CODE'S (coder-search.mjs; the owner, 2026-11-14: "start fixing and filling in gaps on those tools"):
 * their search runs there, with this file's own path check (`inside`: the project; .git as Claude Code's own Grep and Glob
 * reach it, M-a-33) and where Grok's commands are
 * (BASE). `ctx`, from Coder's loop: the owner's Read deny rules and the environment's search settings.
 */
const searchEnv = (ctx) => ({ ...(ctx && typeof ctx === "object" ? ctx : {}), base: BASE, inside: (p, o = {}) => inside(p, { ...o, tool: "search" }) });
export async function toolGrep(args, ctx = {}) { return grepTool(args, searchEnv(ctx)); }
export async function toolGlob(args, ctx = {}) { return globTool(args, searchEnv(ctx)); }

// THE AUDIT (2026-11-05): every private, local and special range, in all its
// written forms (IPv4-mapped IPv6 like ::ffff:7f00:1, NAT64, 6to4, site-local…).
const BLOCK4 = new BlockList(), BLOCK6 = new BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]]) BLOCK4.addSubnet(a, n, "ipv4");
for (const [a, n] of [["::", 128], ["::1", 128], ["::", 96], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 32], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8]]) BLOCK6.addSubnet(a, n, "ipv6");
export function privateAddress(a) {
  const s = String(a).toLowerCase().replace(/^\[|\]$/g, "");
  const v = isIP(s);
  if (!v) return true; // not an address we understand: refuse
  if (v === 4) return BLOCK4.check(s, "ipv4");
  // An IPv4 address written inside IPv6 (::ffff:a.b.c.d or ::ffff:7f00:1) is checked as IPv4 too.
  const m = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(s);
  if (m) { const v4 = m[1] || [parseInt(m[2], 16) >> 8, parseInt(m[2], 16) & 255, parseInt(m[3], 16) >> 8, parseInt(m[3], 16) & 255].join("."); if (BLOCK4.check(v4, "ipv4")) return true; }
  return BLOCK6.check(s, "ipv6");
}
/** A DNS lookup that refuses private addresses AT CONNECT TIME (no swap between checking and fetching). */
export function safeLookup(hostname, opts, cb) {
  lookupCb(hostname, { ...(typeof opts === "object" ? opts : {}), all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = (list || []).filter((x) => !privateAddress(x.address));
    if (!ok.length || ok.length !== list.length) return cb(Object.assign(new Error("that address is on a private network"), { code: "EPRIVATE" }));
    if (opts && opts.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}
/** WITH THE REPO'S NETWORK LIST ON, a request goes through Coder's proxy (the only way out), which checks the list (http hooks; web_fetch has its own, coder-webfetch.mjs). */
function viaProxy(url) {
  const p = process.env.CODER_NET_LIMITED === "1" && (process.env.HTTPS_PROXY || "");
  if (!p) return null;
  const px = new URL(p);
  if (url.protocol === "http:") return { host: px.hostname, port: px.port, path: url.href, headers: { host: url.host } };
  return { createConnection: (_o, cb) => {
    const c = http.request({ host: px.hostname, port: px.port, method: "CONNECT", path: url.hostname + ":" + (url.port || 443) });
    c.on("connect", (res, sock) => {
      if (res.statusCode !== 200) { sock.destroy(); return cb(new ToolError(res.statusCode === 403 ? "request blocked: no rule or allowlist entry allows host " + url.hostname : "the proxy refused " + url.hostname)); }
      cb(null, tls.connect({ socket: gateStream(sock), servername: url.hostname }));
    });
    c.on("error", (e) => cb(e));
    c.end();
  } };
}
/**
 * CLAUDE CODE'S WEBFETCH'S FETCH (the owner, 2026-11-14: "start fixing and filling in gaps on those tools";
 * coder-webfetch.mjs, loaded only for a fetch): the page (as Markdown when it is HTML), a redirect to another host, or a
 * status other than 2xx, as `{ text, facts }` for Coder's loop (FACTS_MARK); through the chat's network list when it is on,
 * never to a private address (Coder's own refusal, kept); a binary page also saved to the scratch folder. `request`: a test's
 * stand-in for the network.
 */
export async function toolWebFetch(args, request = null) {
  const { fetchPage } = await import("./coder-webfetch.mjs");
  // (allow_domains: the person's WebFetch(domain:…) allow rules, put in by Coder's loop, never by the model: they let a site on
  // the blocked list through, coder-webfetch.mjs blockedFetchHost.)
  const a = args || {};
  return fetchPage(a, { allowDomains: Array.isArray(a.allow_domains) ? a.allow_domains.filter((d) => typeof d === "string").slice(0, 200) : [], isPrivate: privateAddress, lookup: safeLookup, proxy: process.env.CODER_NET_LIMITED === "1" ? String(process.env.HTTPS_PROXY || "") : "", scratch: SCRATCH, ...(typeof request === "function" ? { request } : {}) });
}

/**
 * CLAUDE CODE'S LSP TOOL (coder-lsp.mjs runLsp; the owner, 2026-11-14: "start fixing and filling in gaps on those tools"): its
 * answer for Grok and its result object for the hooks (`facts`). The file stays inside the project, never in .git
 * (`inside`), but for one outside the person allowed on a card (FC7, 2026-12-22). `ctx.callMs`: the most it waits for the chat's keeper; none given, as long as its run lasts (Coder's loop gives
 * a lookup the job's time left).
 */
export async function toolLsp(args, ctx = {}) {
  const { runLsp } = await import("./coder-lsp.mjs");
  const callMs = Number(ctx && ctx.callMs);
  return runLsp(args, { root: ROOT, base: BASE, inside: (p) => inside(p, { tool: "lsp" }), scratch: SCRATCH, callMs: Number.isFinite(callMs) && callMs > 0 ? callMs : 0 });
}
/**
 * THE LSP TOOL'S FILE CHECKS, BEFORE ANY HOOK (coder-lsp.mjs fileProblem; Claude Code's validateInput: "File does not exist:
 * …", "Path is not a file: …", "Cannot access file: …"), where the chat's files are seen, from the folder Grok's commands are
 * in: "ok", or the refusal as an error.
 */
export async function toolLspFile(args) {
  const { fileProblem } = await import("./coder-lsp.mjs");
  const filePath = args && typeof args.filePath === "string" ? args.filePath : "";
  // (A null byte is the tool's own refusal, `inside`; an empty path is the folder the commands are in, as Claude Code resolves it.)
  if (filePath.includes("\0")) return "ok";
  const why = await fileProblem(filePath, toolPath(filePath));
  if (why) fail(why);
  return "ok";
}
/**
 * WHAT THE CHAT'S LANGUAGE SERVERS REPORTED SINCE CODER'S LAST STEP (coder-lsp.mjs takeNews), for Coder's loop: JSON of `{ note,
 * shown, notices }`, or "" when no keeper runs.
 */
export async function toolLspTake() {
  const { takeNews } = await import("./coder-lsp.mjs");
  const news = await takeNews(ROOT, { base: BASE });
  return news ? JSON.stringify(news) : "";
}

/**
 * WHEN THE FILES CODER WORKED ON LAST CHANGED, for Coder's app only (no tool Grok has; RUN_TOOLS in coder-agent.mjs
 * lists those): after a long job is summarized, the most recently changed ones are read again, like Claude Code.
 */
export async function toolMtimes({ paths }) {
  const out = [];
  for (const p of (Array.isArray(paths) ? paths : []).slice(0, 50)) {
    try { const { abs } = await inside(String(p), { mustExist: true }); const st = await stat(abs); if (st.isFile()) out.push({ path: showPath(abs), mtime: st.mtimeMs }); } catch { /* gone, or not the project's */ }
  }
  return JSON.stringify(out);
}

/**
 * WHAT IS IN A FOLDER, for Coder's app only (no tool Grok has): an @-mentioned folder comes into the owner's message
 * as its listing (Claude Code's docs: "Directory references show file listings, not contents"). Its folders end in /.
 */
export const LISTING_MAX = 300;
export async function toolListing({ path }) {
  const { abs, rel } = await inside(String(path || ""), { mustExist: true });
  if (!(await stat(abs)).isDirectory()) fail(rel + " is not a folder");
  const all = (await readdir(abs, { withFileTypes: true })).filter((d) => d.name !== ".git").map((d) => d.name + (d.isDirectory() ? "/" : "")).sort();
  if (!all.length) return "(an empty folder)";
  return all.slice(0, LISTING_MAX).join("\n") + (all.length > LISTING_MAX ? "\n[" + (all.length - LISTING_MAX) + " more]" : "");
}

/**
 * A NOTE WHEN A COMMAND CHANGES A FILE CODER READ (the owner, 2026-11-08: "Yes do that too"; Claude Code's docs,
 * "Context Claude Code adds on its own": "A note when a file Claude read earlier changes on disk"). What Claude Code
 * really does, as the owner's two tests in Claude Code showed: a command that changed a file Claude had read says so in
 * its result ("This command modified 1 file you've previously read … Call Read before editing", seen in Claude Code's
 * own session), and a file changed any other way (by a command in the background, or between messages) gets no note.
 * So for each text file Coder reads, writes or edits (up to 256 KB), the file tools keep its time, size and a
 * fingerprint of its bytes in CODER_SEEN_DIR (a folder Coder's app makes for each chat, outside the project; it lasts
 * between messages), at most SEEN_FILES of them, the oldest let go first. The `changed` tool says which changed since.
 */
export const SEEN_FILES = 100;
const seenDir = () => { const d = String(process.env.CODER_SEEN_DIR || ""); return d && isAbsolute(d) ? d : ""; };
const fingerprint = (buf) => createHash("sha256").update(buf).digest("hex");
async function seenList(dir) {
  try { const j = JSON.parse(await readFile(join(dir, "index.json"), "utf8")); return Array.isArray(j) ? j.filter((x) => x && typeof x.abs === "string" && isAbsolute(x.abs) && typeof x.hash === "string") : []; } catch { return []; }
}
/**
 * THE SAME FILE BY ANOTHER SPELLING, on Windows and a Mac, whose disks take a name in any case (2026-12-22): "SRC/App.js" and
 * "src/app.js" are one file, so a read by one counts for the other, and there is one record of it. Before, such an edit was
 * refused as a file never read, and a later write by the first name as one changed by somebody else. → the path its record has.
 */
async function seenPath(list, abs) {
  if ((process.platform !== "win32" && process.platform !== "darwin") || list.some((e) => e.abs === abs)) return abs;
  const fold = (p) => p.normalize("NFC").toLowerCase(), near = list.find((e) => fold(e.abs) === fold(abs));
  if (!near) return abs;
  try { const [a, b] = [await stat(near.abs, { bigint: true }), await stat(abs, { bigint: true })]; return a.ino === b.ino && a.dev === b.dev ? near.abs : abs; } catch { return abs; }
}
async function seenSave(dir, list) { const tmp = join(dir, "index.json." + process.pid + ".tmp"); await writeFile(tmp, JSON.stringify(list)); await rename(tmp, join(dir, "index.json")); }
/**
 * THE RECORD'S LOCK (2026-11-14: a reply's calls side by side, as Claude Code runs them, coder-parallel.mjs). The tools script
 * runs once per call, so reads made at the same time would each take the record, add their file and save it, and all but the
 * last would be lost (edit and write would then say a file was never read). Each change of the record holds this lock: a
 * file made only when it is not there; one older than SEEN_LOCK_STALE_MS was left by a run that was stopped, and is taken
 * over; after SEEN_LOCK_WAIT_MS the change is made without it, as before.
 */
export const SEEN_LOCK_STALE_MS = 10_000, SEEN_LOCK_WAIT_MS = 5_000;
async function seenLocked(fn) {
  const dir = seenDir();
  if (!dir) return fn();
  const lock = join(dir, "index.lock"), until = Date.now() + SEEN_LOCK_WAIT_MS;
  let held = false;
  while (!held) {
    try { await (await openFile(lock, "wx")).close(); held = true; } catch (e) {
      if (!e || e.code !== "EEXIST") break;
      const st = await stat(lock).catch(() => null);
      if (st && Date.now() - st.mtimeMs > SEEN_LOCK_STALE_MS) { await unlink(lock).catch(() => {}); continue; }
      if (Date.now() > until) break;
      await new Promise((ok) => setTimeout(ok, 5 + Math.floor(Math.random() * 20)));
    }
  }
  try { return await fn(); } finally { if (held) await unlink(lock).catch(() => {}); }
}
/** A file's path as the tools take it: from the project's folder, or whole for one of the chat's other repositories. */
function showPath(abs) { const r = relative(ROOT, abs); return r && !climbsOut(r) && !isAbsolute(r) ? r : abs; }
/**
 * EACH LINE'S OWN SHORT FINGERPRINT (8 hex characters, never the line's text), kept next to the file's: what lets the
 * note after a change show the lines it touched, as Claude Code's does (the owner, 2026-11-08: "Yea fix those 4").
 */
const lineMark = (l) => createHash("sha256").update(l).digest("hex").slice(0, 8);
const marksOf = (buf) => fileText(buf).split("\n").map(lineMark).join("");
const marksFile = (dir, abs) => join(dir, "lines-" + fingerprint(Buffer.from(abs)).slice(0, 24) + ".txt");
/**
 * WHERE A FOLLOWED PATH REALLY LANDS, kept only when that is not the path itself (a link, or a folder on the way that is
 * one): what lets the change checker tell "the same file, outside the working folders" from "this path now leads to
 * another file" (changedNow, 2026-12-14).
 */
const realOf = async (abs) => { try { const r = await realpath(abs); return r !== abs ? { real: r } : {}; } catch { return {}; } };
/** Notes a text file as Coder now knows it, after a read, a write or an edit. (A memory file too since 2026-12-22, FC9, for write's check; no note tells of its changes: changedNow.) */
async function remember(...a) { return seenLocked(() => rememberNow(...a)); }
async function rememberNow(abs, buf, { whole = true, cmd = false } = {}) {
  const dir = seenDir();
  const isMem = isMemoryPath(abs, process.env.CODER_MEMORY_FILE);
  if (!dir) return;
  try {
    const st = await stat(abs);
    const all = await seenList(dir);
    abs = await seenPath(all, abs);
    // Shown only in part (markStart), and not seen whole since: still so.
    const keepStart = !whole && all.some((x) => x.abs === abs && x.start === true);
    const list = all.filter((x) => x.abs !== abs);
    const real = st.isFile() ? await realOf(abs) : {};
    if (st.isFile() && buf.length <= READ_WHOLE_MAX) { // a bigger one is not followed
      // `cmd`: shown by a command (its output may have been cut), not read whole by the read tool.
      list.push({ abs, mtime: st.mtimeMs, size: st.size, hash: fingerprint(buf), ...real, ...(keepStart ? { start: true } : {}), ...(cmd ? { cmd: true } : {}), ...(isMem ? { mem: true } : {}) });
      if (!isMem) await writeFile(marksFile(dir, abs), marksOf(buf));
    } else if (st.isFile()) list.push({ abs, mtime: st.mtimeMs, size: st.size, hash: "", ...real, ...(keepStart ? { start: true } : {}), ...(isMem ? { mem: true } : {}) }); // a bigger one: its time and size only (audit L-machine-10)
    while (list.length > SEEN_FILES) { const old = list.shift(); await unlink(marksFile(dir, old.abs)).catch(() => {}); }
    await seenSave(dir, list);
  } catch { /* never costs the tool */ }
}
/**
 * A FILE CODER READ ONLY PART OF (a PARTIAL view): marked, so write does not replace it until it is read again (any
 * other read, a write or an edit of it makes a new record, without the mark), as Claude Code's Write refuses a file
 * read "only partially with a PARTIAL view notice".
 */
async function markPartial(abs) { return seenLocked(() => markPartialNow(abs)); }
async function markPartialNow(abs) {
  const dir = seenDir();
  if (!dir) return;
  try {
    const list = await seenList(dir);
    abs = await seenPath(list, abs);
    const x = list.find((e) => e.abs === abs);
    if (x) { x.partial = true; await seenSave(dir, list); }
  } catch { /* never costs the tool */ }
}
/**
 * AN INSTRUCTION FILE SHOWN ONLY IN PART (Coder's app shows the start of one over its limit, with a note to read the rest:
 * the `seen` app tool with `start`): write does not replace it until it is read all at once, as Claude Code's Write (tried
 * for real, 2026-11-09, a 210,000-character CLAUDE.md in a subfolder, shown up to line 1642: "You were given only the
 * start of this file, and nothing shows that you have since read all of it in one call, so a Write could lose the rest.").
 * A file read whole, written or edited in this chat already stands as it is.
 */
async function markStart(abs, st) { return seenLocked(() => markStartNow(abs, st)); }
async function markStartNow(abs, st) {
  const dir = seenDir();
  if (!dir) return;
  try {
    const list = await seenList(dir);
    abs = await seenPath(list, abs);
    const x = list.find((e) => e.abs === abs);
    if (x && !x.partial && !x.start && !x.cmd) return;
    if (x) x.start = true;
    else list.push({ abs, mtime: st.mtimeMs, size: st.size, hash: "", ...(await realOf(abs)), start: true }); // no fingerprint: its lines were not all seen
    while (list.length > SEEN_FILES) { const old = list.shift(); await unlink(marksFile(dir, old.abs)).catch(() => {}); }
    await seenSave(dir, list);
  } catch { /* never costs the tool */ }
}
/**
 * ONLY SOME LINES SHOWN, AS ASKED (offset or limit): marked `part`, so an edit after it does not say the whole file is in
 * Grok's context, as Claude Code's Edit adds "(file state is current in your context — no need to Read it back)" only for
 * a file read whole (tried, 2026-11-09: a file read with limit 3 was edited without it). Unlike a PARTIAL view, it does not
 * stop write (Claude Code's Write takes a file read with a limit, on newer models). A whole read makes a new record.
 */
async function markPart(abs) { return seenLocked(() => markPartNow(abs)); }
async function markPartNow(abs) {
  const dir = seenDir();
  if (!dir) return;
  try {
    const list = await seenList(dir);
    abs = await seenPath(list, abs);
    const x = list.find((e) => e.abs === abs);
    if (x) { x.part = true; await seenSave(dir, list); }
  } catch { /* never costs the tool */ }
}
/** Read all at once (no offset or limit, nothing left out): no longer shown only in part. */
async function clearStart(abs) { return seenLocked(() => clearStartNow(abs)); }
async function clearStartNow(abs) {
  const dir = seenDir();
  if (!dir) return;
  try {
    const list = await seenList(dir);
    abs = await seenPath(list, abs);
    const x = list.find((e) => e.abs === abs);
    if (x && x.start) { delete x.start; await seenSave(dir, list); }
  } catch { /* never costs the tool */ }
}
/** What this chat knows of a file: its record, null when it was not read, written or edited, undefined when nothing is followed. */
async function seenEntry(abs) {
  const dir = seenDir();
  if (!dir) return undefined;
  const list = await seenList(dir), at = await seenPath(list, abs);
  return list.find((e) => e.abs === at) || null;
}
/**
 * THE LINES A CHANGE TOUCHED, shown as read shows lines, with CHANGE_AROUND lines either side (Claude Code's note, tried
 * side by side: "Here are the relevant changes (shown with line numbers):" then the lines): { lines }, or { big: true }
 * past CHANGE_SHOW_MAX characters ("The changes are not shown here"), or {} without the lines' fingerprints.
 */
export const CHANGE_AROUND = 8, CHANGE_SHOW_MAX = 8000;
function changedLines(was, buf) {
  const old = String(was || "").match(/[0-9a-f]{8}/g);
  if (!old) return {};
  const text = fileText(buf);
  if (!text.length) return { lines: "(it is empty now)" };
  const all = text.split("\n"), now = all.map(lineMark);
  let a = 0;
  while (a < old.length && a < now.length && old[a] === now[a]) a++;
  let b = 0;
  while (b < old.length - a && b < now.length - a && old[old.length - 1 - b] === now[now.length - 1 - b]) b++;
  const shownLines = all.length > 1 && all[all.length - 1] === "" ? all.length - 1 : all.length; // the last newline ends a line
  const first = Math.max(0, a - CHANGE_AROUND), last = Math.min(shownLines - 1, Math.max(a, now.length - b - 1) + CHANGE_AROUND);
  const rows = [];
  for (let i = first; i <= last; i++) rows.push(String(i + 1).padStart(6) + "\t" + all[i]);
  const out = rows.join("\n");
  return out.length > CHANGE_SHOW_MAX ? { big: true } : { lines: out };
}
/**
 * WHICH FILES CHANGED since Coder last read or changed them, for Coder's app only (no tool Grok has):
 * { followed, changed: [{ path } | { path, gone: true }] }, and the files brought up to date. A file only touched (the
 * same bytes) is no change; one grown past 256 KB is a change, and is not followed after. `gone` is said only of a file
 * that is really no longer at its path, wherever that path is (in the working folders or outside them).
 */
export async function toolChanged(o) { return seenLocked(() => changedNow(o)); }
async function changedNow({ reset = false, shown = null } = {}) {
  const dir = seenDir();
  // THE CHANGES CODER'S NOTE HAS NOW SHOWN GROK (its lines, after the round): no longer "changed and not shown", so write
  // may replace them, as Claude Code's Write may once its "changed on disk" note has shown the change.
  if (dir && Array.isArray(shown)) {
    const want = new Set(shown.map(String)), list = await seenList(dir);
    let n = 0;
    for (const x of list) if (x.stale && want.has(showPath(x.abs))) { delete x.stale; n++; }
    if (n) await seenSave(dir, list).catch(() => {});
    return JSON.stringify({ shown: n });
  }
  // A CHAT WITH NO HISTORY (new, or Rewind went back to its very start; the review, 2026-11-08): what Coder read before
  // is no longer in its conversation, so none of it is followed (else a rewind's changes were put down to a command).
  if (dir && reset === true) {
    for (const x of await seenList(dir)) await unlink(marksFile(dir, x.abs)).catch(() => {});
    await seenSave(dir, []).catch(() => {});
    return JSON.stringify({ followed: 0, changed: [] });
  }
  const list = dir ? await seenList(dir) : [];
  const keep = [], changed = [];
  let dirty = false;
  for (const x of list) {
    // A FOLLOWED FILE THE PLAIN PATH CHECK REFUSES IS NOT A VANISHED FILE (the tool audit's RED-3, 2026-12-14, the owner's
    // go-ahead): every file read, written or edited OUTSIDE the working folders (the owner's yes on a card, or a local
    // chat's read) is in this record, and `inside` with no tool and no yes refuses each one. That refusal was taken for
    // "no such file": after any command the file was reported "(deleted or moved)", its read mark was dropped, and the
    // next edit said "File has not been read yet". Claude Code counts a read outside the project as a read (2.1.327:
    // "Fixed Edit refusing with "File has not been read yet" … on unchanged files outside the project that Claude had
    // already read in full") and goes by the file itself (its seedReadState: "If the file on disk changed after that
    // time, Claude Code skips the mark"). So whether the file is there is asked of the disk alone; `inside` only says
    // whether the path is still one the plain check takes.
    // (A memory: another chat's or the person's change to one is no command's; write finds it by itself. FC9, 2026-12-22.)
    if (x.mem === true || isMemoryPath(x.abs, process.env.CODER_MEMORY_FILE)) { keep.push(x); continue; }
    let st = null, plain = true;
    try { await inside(x.abs, { mustExist: true }); } catch { plain = false; }
    try { st = await stat(x.abs); } catch { st = null; }
    const path = showPath(x.abs);
    const drop = () => unlink(marksFile(dir, x.abs)).catch(() => {});
    if (!st || !st.isFile()) { changed.push({ path, gone: true }); dirty = true; await drop(); continue; }
    // (A path the plain check refuses that now LANDS ON ANOTHER FILE than the one Coder was let read, a link pointed
    // elsewhere: changed, truthfully, but none of the new file's lines are shown, and it is read again, through read's own
    // check, before it is edited.)
    if (!plain) {
      const now = await realpath(x.abs).catch(() => "");
      if (now !== (typeof x.real === "string" && x.real ? x.real : x.abs)) { changed.push({ path }); dirty = true; await drop(); continue; }
    }
    if (st.mtimeMs === x.mtime && st.size === x.size) { keep.push(x); continue; }
    dirty = true;
    if (st.size > READ_WHOLE_MAX) { changed.push({ path, big: true }); await drop(); continue; }
    let buf;
    try { buf = await readFile(x.abs); } catch { changed.push({ path, gone: true }); await drop(); continue; }
    const hash = fingerprint(buf);
    if (hash !== x.hash) {
      changed.push({ path, ...changedLines(await readFile(marksFile(dir, x.abs), "utf8").catch(() => ""), buf) });
      await writeFile(marksFile(dir, x.abs), marksOf(buf)).catch(() => {});
    }
    // CHANGED AND NOT SHOWN YET (live test, 2026-11-09: Grok changed mod.txt with a command and wrote over it in the same
    // answer, and write let it through, as this record was already up to date; Claude Code's Write, tried in the same
    // case, said "File has been modified since read"): write refuses it until the note after the round shows the change
    // (`shown`) or Grok reads it again. Only its time changing (the same bytes) is no change.
    keep.push({ ...x, mtime: st.mtimeMs, size: st.size, hash, ...(hash !== x.hash ? { stale: true } : {}) });
  }
  if (dirty) await seenSave(dir, keep).catch(() => {});
  return JSON.stringify({ followed: keep.length, changed });
}
/**
 * A FILE A COMMAND SHOWED (cat, head, sed -n 'X,Yp' … run on one file: viewedFile in coder-compact.mjs), followed as a
 * read file is, for Coder's app only (no tool Grok has). Claude Code counts such a command as a read for this too (the
 * owner, 2026-11-08: "Yea fix those 4"; tried side by side: after `cat notes.txt`, its `sed` that changed the file said
 * "This command modified 1 file you've previously read: notes.txt"). Coder followed only what its own tools read before.
 */
export async function toolSeen({ path, start = false }) {
  const { abs } = await inside(String(path || ""), { mustExist: true });
  const st = await stat(abs);
  if (start === true) { if (!st.isFile()) return "not followed"; await markStart(abs, st); return "shown in part"; }
  if (!st.isFile() || st.size > READ_WHOLE_MAX) return "not followed";
  // Read only partly before (a PARTIAL view): still so, as in Claude Code (its `cat` of the file did not count as reading
  // the rest: "File has not been read yet"), so write does not replace the lines Coder never saw.
  const was = await seenEntry(abs);
  await remember(abs, await readFile(abs), { whole: false, cmd: true });
  if (was && was.partial) await markPartial(abs);
  return "followed";
}

/**
 * THE OWNER'S PICTURES, SAVED AS FILES CODER CAN OPEN AGAIN (the owner, 2026-11-08: "Fix those 3"; Claude Code 2.1.275:
 * pasted and attached images "are now saved where Claude can open them as files"), for Coder's app only (no tool Grok
 * has): in the project's PICTURES folder, which is never saved to the branch (NEVER_COMMIT in server.mjs). The newest
 * PICTURES_KEEP stay; their names start with when they were sent.
 */
export const PICTURES = ".coder-pictures", PICTURES_KEEP = 50;
/**
 * A PICTURE THE OWNER ATTACHED, MADE BIG ENOUGH FOR GROK (round 5 of the live test, 2026-11-12, the owner: "fix all 10"):
 * xAI refuses one under PIC_MIN_SIDE pixels a side or PIC_MIN_PIXELS in all, and the whole turn ended. One that small is
 * enlarged as a command's printed picture is (picMinFit: each pixel a block, a white margin where a side is still short),
 * as a PNG (a JPEG stays a JPEG). Answers JSON: `{ same: true }` when it fits already (or its size can't be read), else
 * `{ type, data, w, h, from: { w, h } }`, or `{ why }` when it could not be enlarged.
 */
export async function toolFitPicture({ type, data }) {
  const kind = { "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp", "image/gif": "gif" }[type];
  if (!kind || typeof data !== "string" || !data || !/^[A-Za-z0-9+/]+=*$/.test(data)) fail("give a picture: its type and data");
  const buf = Buffer.from(data, "base64");
  const s = picSize(buf), fit = s && picMinFit(s.w, s.h);
  if (!fit) return JSON.stringify({ same: true, ...(s || {}) });
  const to = kind === "jpeg" ? "jpeg" : "png";
  const e = await picEnlarge(buf, kind, s, fit, to);
  if (e.code === -2) return JSON.stringify({ why: "this computer has no ImageMagick to enlarge it (" + installHint("imagemagick") + ")", from: s });
  if (e.code !== 0 || !e.out.length) return JSON.stringify({ why: "it could not be enlarged", from: s });
  const got = picSize(e.out) || { w: fit.w, h: fit.h };
  return JSON.stringify({ type: "image/" + to, data: e.out.toString("base64"), w: got.w, h: got.h, from: s });
}
export async function toolSavePicture({ name, type, data }) {
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" }[type];
  if (!ext || typeof name !== "string" || !/^[\w.-]{1,80}$/.test(name) || typeof data !== "string" || !data || !/^[A-Za-z0-9+/]+=*$/.test(data)) fail("give a picture: its name, type and data");
  const { abs, rel } = await inside(PICTURES + "/" + name + "." + ext);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, Buffer.from(data, "base64"));
  const all = (await readdir(dirname(abs))).filter((f) => !f.startsWith(".")).sort();
  for (const f of all.slice(0, Math.max(0, all.length - PICTURES_KEEP))) await unlink(join(dirname(abs), f)).catch(() => {});
  return rel;
}

// ── WHAT A COMMAND CHANGED ───────────────────────────────────────────────────
/**
 * THE FILES A COMMAND CHANGED, AS CLAUDE CODE RECORDS THEM (tool 4, the owner, 2026-11-09: "Yes do that i thought we did
 * that"; Claude Code 2.1.269 on, its hooks reference: "When a Bash command changes files in a Git repository, Claude Code
 * can record what changed … The list covers what changed under the repository while the command ran. Files that Git
 * ignores and files in submodules aren't listed"; its settings: "you see their diff in the terminal after the command").
 * `snap`, before the command, takes the repository's files as they are; `snapdiff`, after it, takes them again and
 * compares. Both run as the AI's user, like every tool here: git's index is copied into a private folder and what git
 * writes goes there too (the repository's own git folder is root's, and only read), so nothing of the repository changes.
 * Claude Code's limits: at most 200 changed files named, diffs of up to 5, 400 lines and 64,000 characters of them. A file
 * over 5 MB is not read, only named (then the diff is incomplete, `unavailable`, as Claude Code marks it); a command that
 * left more than 20,000 files or 256 MB to look at gets no diff (`unavailable`).
 */
export const SNAP_DIFF_FILES = 5, SNAP_CHANGED_MAX = 200, SNAP_LINES = 400, SNAP_CHARS = 64_000;
export const SNAP_FILE_MAX = 5_000_000, SNAP_TOTAL_MAX = 256_000_000, SNAP_LIST_MAX = 20_000, SNAP_GIT_MS = 10_000;
const SNAP_RE = /^coder-snap-[A-Za-z0-9]{6}$/;
const SNAP_KEEP_MS = 60 * 60 * 1000;
/** One git command for the snapshot: its output as bytes (null past 32 MB), within SNAP_GIT_MS. */
function snapGit(args, { cwd, env }) {
  return new Promise((done) => {
    const chunks = []; let size = 0, err = "";
    const p = spawn("git", ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "--no-optional-locks", ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch { /* gone */ } }, SNAP_GIT_MS);
    p.stdout.on("data", (b) => { size += b.length; if (size <= 32 * 1024 * 1024) chunks.push(b); else { try { p.kill("SIGKILL"); } catch { /* gone */ } } });
    p.stderr.on("data", (b) => { if (err.length < 2000) err += b; });
    p.on("error", (e) => { clearTimeout(t); done({ code: -1, out: Buffer.alloc(0), err: e.message }); });
    p.on("close", (code) => { clearTimeout(t); done({ code: size > 32 * 1024 * 1024 ? -1 : code, out: Buffer.concat(chunks), err }); });
  });
}
/** A repository folder the commands may work in: the project's, or one of the chat's other repositories (CODER_EXTRA_ROOTS). */
function snapRoot(root) {
  const roots = [ROOT, ...String(process.env.CODER_EXTRA_ROOTS || "").split(delimiter).filter((x) => x && isAbsolute(x))].map((x) => resolve(x));
  const r = typeof root === "string" && isAbsolute(root) && !root.includes("\0") ? resolve(root) : "";
  if (!r || !roots.includes(r)) fail("not one of the chat's repositories");
  return r;
}
/** The repository's files as they are now, written as a git tree in the snapshot's folder. `{ tree, big }` or `{ why }`. */
async function snapTake(root, dir, gitDir, { since = null } = {}) {
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index"), GIT_OBJECT_DIRECTORY: join(dir, "objects"), GIT_ALTERNATE_OBJECT_DIRECTORIES: join(gitDir, "objects"), GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" };
  // What git has to read: what changed since the index (and new files git does not ignore). Files that are too big are
  // named, by size and time, and left out of git's tree.
  const ls = await snapGit(["ls-files", "-z", "-o", "-m", "--exclude-standard"], { cwd: root, env });
  if (ls.code !== 0) return { why: "git could not list the files" };
  const names = [...new Set(ls.out.toString("utf8").split("\0").filter((x) => x && !x.endsWith("/")))];
  if (names.length > SNAP_LIST_MAX) return { why: "too many files" };
  const big = [];
  let total = 0;
  for (const n of names) {
    const st = await lstat(join(root, n)).catch(() => null);
    if (!st || !st.isFile()) continue;
    if (st.size > SNAP_FILE_MAX) big.push({ path: n, size: st.size, at: Math.round(st.mtimeMs) });
    else if ((total += st.size) > SNAP_TOTAL_MAX) return { why: "too much to read" };
  }
  if (big.length > SNAP_CHANGED_MAX) return { why: "too many big files" };
  const add = await snapGit(["add", "-A", "--ignore-errors", "--", ".", ...big.map((b) => ":(exclude,literal)" + b.path)], { cwd: root, env });
  if (add.code !== 0 && /^fatal:/m.test(add.err)) return { why: "git could not read the files" };
  const wt = await snapGit(["write-tree"], { cwd: root, env });
  const tree = wt.out.toString("utf8").trim();
  if (wt.code !== 0 || !/^[0-9a-f]{40,64}$/.test(tree)) return { why: "git could not write the snapshot" };
  // A big file that was there before, unchanged, is no change.
  const before = new Map(((since && since.big) || []).map((b) => [b.path, b]));
  const bigChanged = big.filter((b) => { const was = before.get(b.path); return !was || was.size !== b.size || was.at !== b.at; }).map((b) => b.path);
  for (const [p0] of before) if (!big.some((b) => b.path === p0) && !(await lstat(join(root, p0)).then(() => true, () => false))) bigChanged.push(p0);
  return { tree, big, bigChanged, env };
}
/** Old snapshot folders (a job that ended before its command did) go. */
async function snapSweep() {
  const now = Date.now();
  for (const n of await readdir(tmpdir()).catch(() => [])) {
    if (!SNAP_RE.test(n)) continue;
    const st = await lstat(join(tmpdir(), n)).catch(() => null);
    if (st && st.isDirectory() && now - st.mtimeMs > SNAP_KEEP_MS) await rm(join(tmpdir(), n), { recursive: true, force: true }).catch(() => {});
  }
}
/** Before the command: `{ id }` (the snapshot's folder), or `{ unavailable: true, why }`. With `drop`, that snapshot goes. */
export async function toolSnap({ root, drop } = {}) {
  if (drop !== undefined) {
    if (typeof drop !== "string" || !SNAP_RE.test(drop)) fail("not a snapshot");
    await rm(join(tmpdir(), drop), { recursive: true, force: true });
    return JSON.stringify({ dropped: true });
  }
  const top = snapRoot(root);
  await snapSweep();
  const g = await snapGit(["rev-parse", "--absolute-git-dir", "--show-toplevel"], { cwd: top, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  const [gitDir, shown] = g.out.toString("utf8").split("\n");
  if (g.code !== 0 || !gitDir || resolve(shown || "") !== top) return JSON.stringify({ unavailable: true, why: "not a git repository" });
  const dir = await mkdtemp(join(tmpdir(), "coder-snap-"));
  try {
    await mkdir(join(dir, "objects"));
    // git's own index, so only what changed since it is read again.
    await writeFile(join(dir, "index"), await readFile(join(gitDir, "index")).catch(() => Buffer.alloc(0)));
    if (!(await stat(join(dir, "index"))).size) await unlink(join(dir, "index"));
    const s = await snapTake(top, dir, gitDir);
    if (s.why) { await rm(dir, { recursive: true, force: true }); return JSON.stringify({ unavailable: true, why: s.why }); }
    await writeFile(join(dir, "state.json"), JSON.stringify({ root: top, gitDir, tree: s.tree, big: s.big }));
    return JSON.stringify({ id: dir.slice(tmpdir().length + 1) });
  } catch (e) { await rm(dir, { recursive: true, force: true }).catch(() => {}); return JSON.stringify({ unavailable: true, why: String((e && e.message) || e).slice(0, 200) }); }
}
/** A file's diff, as lines (its hunks: "@@ …", then "+", "-" and " " lines); `binary` when git shows no lines for it. */
async function snapFileDiff(env, root, a, b, path) {
  const d = await snapGit(["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "-U3", a, b, "--", ":(literal)" + path], { cwd: root, env });
  const text = d.out.toString("utf8");
  if (d.code !== 0) return { lines: [], binary: true };
  const all = text.split("\n");
  const at = all.findIndex((l) => l.startsWith("@@"));
  if (at < 0) return { lines: [], binary: /^Binary files /m.test(text) };
  const lines = all.slice(at);
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return { lines, binary: false };
}
/**
 * After the command: what changed, in Claude Code's terms: `changedFiles` (full paths, at most 200), `files` (the diffs of
 * up to 5: path, kind "create" | "update" | "delete", add, del, lines, more), `moreFiles` (changed files with no diff
 * here) and `unavailable` (incomplete, or none could be taken). The snapshot's folder goes.
 */
export async function toolSnapDiff({ id } = {}) {
  if (typeof id !== "string" || !SNAP_RE.test(id)) fail("not a snapshot");
  const dir = join(tmpdir(), id);
  try {
    const st = JSON.parse(await readFile(join(dir, "state.json"), "utf8"));
    const root = snapRoot(st.root);
    const after = await snapTake(root, dir, st.gitDir, { since: st });
    if (after.why) return JSON.stringify({ changedFiles: [], files: [], moreFiles: 0, unavailable: true, why: after.why });
    const dt = await snapGit(["diff-tree", "-r", "-z", "--no-renames", "--raw", st.tree, after.tree], { cwd: root, env: after.env });
    if (dt.code !== 0) return JSON.stringify({ changedFiles: [], files: [], moreFiles: 0, unavailable: true, why: "git could not compare" });
    const parts = dt.out.toString("utf8").split("\0");
    const changes = [];
    for (let k = 0; k + 1 < parts.length; k += 2) {
      const m = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([ACDMTUX])/.exec(parts[k]);
      if (!m) continue;
      // A submodule (a folder of its own repository) is never listed.
      if (m[1] === "160000" || m[2] === "160000") continue;
      changes.push({ path: parts[k + 1], kind: m[3] === "A" ? "create" : m[3] === "D" ? "delete" : "update" });
    }
    const big = [...new Set(after.bigChanged)].filter((p0) => !changes.some((c) => c.path === p0));
    const all = [...changes.map((c) => c.path), ...big].sort();
    const files = [];
    let lines = 0, chars = 0;
    for (const c of changes.sort((x, y) => (x.path < y.path ? -1 : 1)).slice(0, SNAP_DIFF_FILES)) {
      const d = await snapFileDiff(after.env, root, st.tree, after.tree, c.path);
      const add = d.lines.filter((l) => l[0] === "+").length, del = d.lines.filter((l) => l[0] === "-").length;
      const kept = [];
      for (const l of d.lines) { if (lines + 1 > SNAP_LINES || chars + l.length > SNAP_CHARS) break; kept.push(l.slice(0, 2000)); lines++; chars += l.length; }
      files.push({ path: join(root, c.path), kind: c.kind, add, del, lines: kept, ...(d.lines.length > kept.length ? { more: d.lines.length - kept.length } : {}), ...(d.binary ? { binary: true } : {}) });
    }
    // (createdFiles, deletedFiles: "The paths in changedFiles that Claude Code can tell were created or deleted. Each field is
    // absent when empty." Claude Code 2.1.335; 2026-12-07.)
    const listed = new Set(all.slice(0, SNAP_CHANGED_MAX));
    const kindOf = (k) => changes.filter((c) => c.kind === k && listed.has(c.path)).map((c) => join(root, c.path));
    const createdFiles = kindOf("create"), deletedFiles = kindOf("delete");
    return JSON.stringify({ changedFiles: all.slice(0, SNAP_CHANGED_MAX).map((p0) => join(root, p0)), ...(createdFiles.length ? { createdFiles } : {}), ...(deletedFiles.length ? { deletedFiles } : {}), files, moreFiles: Math.max(0, all.length - files.length), ...(big.length ? { unavailable: true } : {}) });
  } catch (e) {
    return JSON.stringify({ changedFiles: [], files: [], moreFiles: 0, unavailable: true, why: String((e && e.message) || e).slice(0, 200) });
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

/**
 * AN HTTP HOOK'S REQUEST (coder-hooks.mjs; Claude Code's HTTP hooks: "Claude Code sends the hook's JSON input as the POST
 * request body with Content-Type: application/json"): sent from here, Coder's machine, through the chat's network list as
 * web_fetch is (a local address, such as http://localhost:8080, goes straight there). Its headers' $VAR and ${VAR} are the
 * owner's variables it may use, any other empty ("References to unlisted variables are replaced with empty strings").
 * Answers `{ status, body }`, `{ error }` or `{ timedOut: true }`, as JSON (the answer's first 1 MB).
 */
export async function toolHttpHook({ url, headers = {}, allowed = [], body = "", timeoutMs = 600_000 }) {
  let u;
  try { u = new URL(String(url)); } catch { return JSON.stringify({ error: "not a web address" }); }
  if (u.protocol !== "http:" && u.protocol !== "https:") return JSON.stringify({ error: "not an http or https address" });
  const ok = new Set((Array.isArray(allowed) ? allowed : []).map(String));
  const fill = (v) => String(v).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_m, a, b) => { const k = a || b; return ok.has(k) && typeof process.env[k] === "string" ? process.env[k] : ""; });
  const h = { "content-type": "application/json" };
  for (const [k, v] of Object.entries(headers && typeof headers === "object" ? headers : {})) if (/^[A-Za-z0-9-]{1,100}$/.test(k) && typeof v === "string" && !/^(content-length|host|transfer-encoding|connection)$/i.test(k)) h[k.toLowerCase()] = fill(v).replace(/[\r\n]/g, "");
  const data = Buffer.from(String(body));
  h["content-length"] = String(data.length);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  const px = local ? null : viaProxy(u);
  const mod = u.protocol === "https:" ? https : http;
  const limit = Math.max(1000, Math.min(600_000, Number(timeoutMs) || 600_000));
  return await new Promise((done) => {
    let over = false;
    const timer = setTimeout(() => { over = true; try { req.destroy(new Error("timed out")); } catch { /* gone */ } done(JSON.stringify({ timedOut: true })); }, limit);
    const onRes = (res) => {
      const chunks = []; let size = 0;
      res.on("data", (c) => { size += c.length; if (size <= 1_000_000) chunks.push(c); });
      res.on("end", () => { clearTimeout(timer); if (!over) done(JSON.stringify({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") })); });
      res.on("error", (e) => { clearTimeout(timer); if (!over) done(JSON.stringify({ error: String((e && e.message) || e).slice(0, 300) })); });
    };
    const req = px && px.path ? http.request({ ...px, method: "POST", headers: { ...h, ...px.headers } }, onRes) : mod.request(u, { method: "POST", headers: h, ...(px || {}) }, onRes);
    req.on("error", (e) => { clearTimeout(timer); if (!over) done(JSON.stringify({ error: String((e && e.message) || e).slice(0, 300) })); });
    req.end(data);
  });
}
/**
 * THE FILES FILECHANGED HOOKS WATCH, AS THEY ARE NOW (coder-agent.mjs's fileWatch): each full path's time and size, or
 * `gone`. Only looked at, never read, and with the AI's own rights.
 */
export async function toolStamps({ paths }) {
  const out = [];
  for (const p of (Array.isArray(paths) ? paths : []).slice(0, 200)) {
    // (A Windows path too, D:\x: no FileChanged hook ran there. FC38, 2026-12-22.)
    if (!isFullPath(p) || p.length > 4096) continue;
    try { const st = await stat(gitBashPath(p)); out.push({ path: p, mtime: st.mtimeMs, size: st.size }); } catch { out.push({ path: p, gone: true }); }
  }
  return JSON.stringify(out);
}

/**
 * A MONITOR ON A WEBSOCKET (Claude Code's Monitor `ws` source: "When a server already pushes events over a WebSocket, Claude
 * can connect to it directly instead of writing a polling script"): this runs as the monitor's command, in the room, and each
 * line it prints is one JSON value: a text message ("each one becomes one event, even when the message spans multiple
 * lines"), "[binary frame, N bytes]" for a binary one ("not passed through"), and at its end an object: `{ close, reason }`
 * when the socket closed ("the watch ends and Claude receives the close code"), `{ tooBig }` for a message over 1 MiB ("the
 * watch ends"), `{ error }` when it could not connect. Through the chat's network list as web_fetch is; with none, never to a
 * private, link-local or cloud-metadata address, "including hostnames that your machine resolves to one".
 */
export const WS_MAX = 1024 * 1024;
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
/**
 * BEHIND THE GATE'S PROXY: the same path web_fetch takes (coder-webfetch.mjs requestOnce). The host name goes to the gate
 * as it is, in the CONNECT line and its Host header, and the gate looks it up and decides (its own lists and the chat's
 * network list). Coder no longer looks the host up itself first: inside the room a name may not resolve at all, so an
 * allowed host failed with "could not resolve" (live, 2026-11-27). No variable is needed.
 */
/** Claude Code's cloud answer for a private address ("Destination IP is in a private/reserved range", x-deny-reason private_dest_ip). */
export const PRIVATE_DEST = "Destination IP is in a private/reserved range";
/** A WebSocket address whose host is a private or the machine's own address, written as one (or localhost). */
export function wsPrivateHost(url) {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  return !!isIP(host) && privateAddress(host);
}
/** The gate's no, in web_fetch's words: a private address, a host not on the list, or any other refusal. */
export function wsGateRefusal(res, host) {
  const h = (res && res.headers) || {}, reason = String(h["x-deny-reason"] || ""), perr = String(h["x-proxy-error"] || "");
  if (res && res.statusCode === 403 && reason === "private_dest_ip") return PRIVATE_DEST;
  return res && res.statusCode === 403 ? "request blocked: no rule or allowlist entry allows host " + host : "the proxy refused " + host;
}
export async function toolWsWatch({ url, protocols = [] }, { out = (t) => process.stdout.write(t), allowPrivate = false, proxy = null } = {}) {
  const say = (v) => out(JSON.stringify(v) + "\n");
  let u;
  try { u = new URL(String(url)); } catch { say({ error: "not a WebSocket address" }); return ""; }
  if (u.protocol !== "ws:" && u.protocol !== "wss:") { say({ error: "not a ws:// or wss:// address" }); return ""; }
  const secure = u.protocol === "wss:", host = u.hostname.replace(/^\[|\]$/g, ""), port = Number(u.port) || (secure ? 443 : 80);
  // (A private address refused here, before the network gate, in Claude Code's words: live test of the parameters tab,
  // 2026-11-24, ws://127.0.0.1 was refused by the gate's "no rule allows host" instead.)
  if (!allowPrivate && wsPrivateHost(url)) { say({ error: PRIVATE_DEST }); return ""; }
  const px = proxy !== null ? proxy : process.env.CODER_NET_LIMITED === "1" && (process.env.HTTPS_PROXY || "");
  // 1. ITS CONNECTION: through the proxy (CONNECT), or straight, refusing a private address.
  const got = await new Promise((done) => {
    if (px) {
      const p = new URL(px);
      const target = (host.includes(":") ? "[" + host + "]" : host) + ":" + port;
      const c = http.request({ host: p.hostname, port: p.port || 80, method: "CONNECT", path: target, headers: { host: target } });
      c.on("connect", (res, sock) => { if (res.statusCode !== 200) { sock.destroy(); return done({ error: wsGateRefusal(res, host) }); } done({ sock }); });
      c.on("error", (e) => done({ error: String((e && e.message) || e).slice(0, 300) }));
      c.end();
      return;
    }
    // (`allowPrivate`: a test's own server on this computer; never from the command line.)
    if (!allowPrivate && isIP(host) && privateAddress(host)) return done({ error: "that address is on a private network" });
    const sock = net.connect({ host, port, ...(allowPrivate ? {} : { lookup: safeLookup }) });
    sock.once("connect", () => done({ sock }));
    sock.once("error", (e) => done({ error: e && e.code === "EPRIVATE" ? "that address is on a private network" : String((e && e.message) || e).slice(0, 300) }));
  });
  if (got.error) { say({ error: got.error }); return ""; }
  let sock = got.sock;
  if (secure) {
    sock = await new Promise((done) => {
      const t = tls.connect({ socket: got.sock, servername: isIP(host) ? undefined : host, ALPNProtocols: ["http/1.1"] });
      t.once("secureConnect", () => done(t));
      t.once("error", (e) => { say({ error: String((e && e.message) || e).slice(0, 300) }); done(null); });
    });
    if (!sock) return "";
  }
  // 2. THE HANDSHAKE (RFC 6455): its key, the protocols offered, and the answer checked.
  const key = randomBytes(16).toString("base64");
  const list = (Array.isArray(protocols) ? protocols : []).filter((x) => typeof x === "string" && x);
  sock.write("GET " + (u.pathname || "/") + (u.search || "") + " HTTP/1.1\r\nHost: " + u.host + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n" + (list.length ? "Sec-WebSocket-Protocol: " + list.join(", ") + "\r\n" : "") + "User-Agent: Coder\r\n\r\n");
  return await new Promise((finishAll) => {
    let head = Buffer.alloc(0), open = false, buf = Buffer.alloc(0), parts = [], partsLen = 0, partsOp = 0, ended = false;
    const end = (v) => { if (ended) return; ended = true; if (v) say(v); try { sock.end(); } catch { /* gone */ } const k = setTimeout(() => { try { sock.destroy(); } catch { /* gone */ } }, 500); if (typeof k.unref === "function") k.unref(); finishAll(""); };
    const send = (op, payload = Buffer.alloc(0)) => {
      const mask = randomBytes(4), body = Buffer.from(payload), n = body.length;
      const h = n < 126 ? Buffer.from([0x80 | op, 0x80 | n]) : (() => { const b = Buffer.alloc(4); b[0] = 0x80 | op; b[1] = 0x80 | 126; b.writeUInt16BE(n, 2); return b; })();
      for (let i = 0; i < n; i++) body[i] ^= mask[i % 4];
      try { sock.write(Buffer.concat([h, mask, body])); } catch { /* gone */ }
    };
    const frames = () => {
      for (;;) {
        if (buf.length < 2) return;
        const fin = (buf[0] & 0x80) !== 0, op = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f, at = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
        else if (len === 127) { if (buf.length < 10) return; const big = buf.readBigUInt64BE(2); if (big > BigInt(WS_MAX)) return end({ tooBig: Number(big) }); len = Number(big); at = 10; }
        if (masked) at += 4;
        // ("Messages larger than 1 MiB: the watch ends", before their bytes are kept.)
        if ((op === 0 || op === 1 || op === 2) && (op === 0 ? partsLen : 0) + len > WS_MAX) return end({ tooBig: (op === 0 ? partsLen : 0) + len });
        if (buf.length < at + len) return;
        let payload = buf.subarray(at, at + len);
        if (masked) { const m = buf.subarray(at - 4, at); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i % 4]; }
        buf = buf.subarray(at + len);
        if (op === 8) { const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005; const reason = payload.length > 2 ? payload.subarray(2).toString("utf8").slice(0, 300) : ""; send(8, payload.subarray(0, 2)); return end({ close: code, ...(reason ? { reason } : {}) }); }
        if (op === 9) { send(10, payload.subarray(0, 125)); continue; }
        if (op === 10) continue;
        if (op === 1 || op === 2) { partsOp = op; parts = [payload]; partsLen = payload.length; }
        else if (op === 0 && parts.length) { parts.push(payload); partsLen += payload.length; }
        else continue;
        if (!fin) continue;
        const whole = Buffer.concat(parts);
        parts = []; partsLen = 0;
        say(partsOp === 1 ? whole.toString("utf8") : "[binary frame, " + whole.length + " bytes]");
      }
    };
    sock.on("data", (chunk) => {
      if (ended) return;
      if (open) { buf = Buffer.concat([buf, chunk]); return frames(); }
      head = Buffer.concat([head, chunk]);
      const k = head.indexOf("\r\n\r\n");
      if (k < 0) { if (head.length > 16384) end({ error: "the server's answer to the handshake was too long" }); return; }
      const lines = head.subarray(0, k).toString("latin1").split("\r\n");
      const status = /^HTTP\/1\.[01] (\d{3})/.exec(lines[0] || "");
      const hdr = Object.fromEntries(lines.slice(1).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()]; }));
      if (!status || status[1] !== "101") return end({ error: "the server did not open a WebSocket (HTTP " + (status ? status[1] : "?") + ")" });
      if (hdr["sec-websocket-accept"] !== createHash("sha1").update(key + WS_GUID).digest("base64")) return end({ error: "the server's handshake answer was wrong" });
      open = true;
      buf = head.subarray(k + 4);
      frames();
    });
    // (A socket that ends with no close frame: 1006, "abnormal closure".)
    sock.on("close", () => end({ close: 1006 }));
    sock.on("error", (e) => end(open ? { close: 1006, reason: String((e && e.message) || e).slice(0, 300) } : { error: String((e && e.message) || e).slice(0, 300) }));
  });
}

/**
 * A PAGE GLOOPY PUBLISHES (owner, 2026-11-09; Grok Bot's Pages: "a report, a memo, a dashboard, a tracker, or an
 * explainer"), for the service only (no tool Grok has): the HTML file Gloopy wrote, read as `dev` from inside its
 * folder (never through a link out of it), at most PAGE_MAX.
 */
export const PAGE_MAX = 512 * 1024;
export async function toolPageFile({ path }) {
  const { abs, rel } = await inside(path, { mustExist: true });
  const st = await stat(abs);
  if (!st.isFile()) fail(rel + " is not a file");
  if (!/\.html?$/i.test(abs)) fail("a page is an .html file: write the page as one HTML file (its own <style>, and <script> if it needs one), then publish that");
  if (st.size > PAGE_MAX) fail(rel + " is " + Math.ceil(st.size / 1024) + " KB; a page is at most " + PAGE_MAX / 1024 + " KB");
  return JSON.stringify({ path: rel, size: st.size, html: (await readFile(abs)).toString("utf8") });
}

/**
 * GLOOPY'S FILES (owner, 2026-11-09: "4"; Grok Bot reads "images, audio, video, PDFs, Office documents, CSV, JSON..." you
 * attach, and its files "appear as cards in the conversation"), for the service only (no tool Grok has), run as `dev`:
 * `save_file` puts a file the owner gave into the folder's files/ (never over another: "name (2).pdf"); `send_file`
 * reads one Gloopy made, from inside its folder (never through a link out of it), at most FILE_SEND_MAX.
 */
export const FILES_DIR = "files", FILE_SEND_MAX = 5 * 1024 * 1024;
const fileName = (n) => typeof n === "string" && /^[^/\\\0\n\r]{1,120}$/.test(n) && !n.startsWith(".") && n.trim() === n;
export async function toolSaveFile({ name, data }) {
  if (!fileName(name) || typeof data !== "string" || !/^[A-Za-z0-9+/]*=*$/.test(data)) fail("give a file: its name and data");
  name = fitName(name); // (A long name in letters of 3 bytes each is more than a disk takes.)
  const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; n <= 100; n++) { // (The hundredth and on by the time: a phone calls every picture "image.jpg".)
    const { abs, rel } = await inside(join(ROOT, FILES_DIR, n === 1 ? name : stem + " (" + (n < 100 ? n : Date.now()) + ")" + ext));
    await mkdir(dirname(abs), { recursive: true });
    let fh;
    try { fh = await openFile(abs, "wx"); } catch (e) { if (e && e.code === "EEXIST") continue; throw e; }
    try { await fh.writeFile(Buffer.from(data, "base64")); } finally { await fh.close(); }
    return relative(ROOT, abs) || rel;
  }
  fail("too many files named " + name);
}
/**
 * A FILE THE OWNER ATTACHED IN A CODER CHAT (audit M-d-14, "Go Claude Code way", 2026-11-22; Claude Code's cloud sessions
 * save a message's attached files in the session's uploads folder): in the project's .coder-files folder, never saved to
 * the branch (NEVER_COMMIT), never over another file (a second of the same name gets " (2)"). Answers its path.
 */
export const UPLOADS_DIR = ".coder-files";
export async function toolSaveUpload({ name, data }) {
  if (!fileName(name) || typeof data !== "string" || !/^[A-Za-z0-9+/]*=*$/.test(data)) fail("give a file: its name and data");
  name = fitName(name); // (A long name in letters of 3 bytes each is more than a disk takes.)
  const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; n <= 100; n++) { // (The hundredth and on by the time: a phone calls every picture "image.jpg".)
    const { abs, rel } = await inside(join(ROOT, UPLOADS_DIR, n === 1 ? name : stem + " (" + (n < 100 ? n : Date.now()) + ")" + ext));
    await mkdir(dirname(abs), { recursive: true });
    let fh;
    try { fh = await openFile(abs, "wx"); } catch (e) { if (e && e.code === "EEXIST") continue; throw e; }
    try { await fh.writeFile(Buffer.from(data, "base64")); } catch (e) { await fh.close().catch(() => {}); await unlink(abs).catch(() => {}); throw e; }
    await fh.close();
    return relative(ROOT, abs) || rel;
  }
  fail("too many files named " + name);
}
/** A page's file saved at a path the owner allowed on a card (the artifact tool's read with out_dir, 2026-12-02): → its path. */
export async function toolSaveAt({ path, data }) {
  if (typeof data !== "string" || !/^[A-Za-z0-9+/]*=*$/.test(data)) fail("give the file's data");
  const { abs, rel } = await inside(path, { tool: "write" });
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, Buffer.from(data, "base64"));
  return relative(ROOT, abs) || rel;
}
/** The most a file read this way can be (an artifact's page, as Claude Code's: 32 MiB since its 2.1.352; 2026-12-21, PG1). */
export const FILE_READ_MAX = 32 * 1024 * 1024;
/** (`noKeys`, 2026-12-22: a file put on a page: never one keys are kept in, by its own path or where it really is; coder-keyfiles.mjs.) */
export async function toolSendFile({ path, max, noKeys }) {
  // (tool "read": a path outside the working folders the owner allowed on a card is read too, an artifact's file_path: OUTSIDE_OK.)
  const { abs, rel } = await inside(path, { mustExist: true, tool: "read" });
  if (noKeys === true && (isKeyPath(abs) || isKeyPath(await realpath(abs)))) fail(rel + " is refused: " + KEY_REFUSED + ". Tell the owner it was not uploaded.");
  const st = await lstat(abs);
  if (!st.isFile()) fail((rel || String(path)) + " is not a file" + (st.isDirectory() ? " but a folder (send one file, or a .zip of it)" : ""));
  const most = Number.isInteger(max) && max > 0 ? Math.min(max, FILE_READ_MAX) : FILE_SEND_MAX;
  if (st.size > most) fail(rel + " is " + (st.size / 1048576).toFixed(1) + " MB; a file you " + (most > FILE_SEND_MAX ? "publish" : "send") + " is at most " + most / 1048576 + " MB (make it smaller, or split it)");
  if (!st.size) fail(rel + " is empty");
  return JSON.stringify({ path: rel, name: abs.split(sep).pop(), size: st.size, data: (await readFile(abs)).toString("base64") });
}

/**
 * A FILE SENT TO THE OWNER IN A LOCAL CHAT (send_user_file, 2026-12-17): the file is already on the owner's computer, so
 * nothing is read or uploaded; this only says it is there and is a regular file (not a folder), with its full path, name and
 * size, and a PDF's page count when that is cheap (a PDF of at most 20 MB, its "/Type /Page" marks counted). The path is
 * checked as read's is (inside the chat's folders, or outside when the owner allowed it: `outside`).
 */
export const SENT_PAGES_MAX = 20 * 1024 * 1024;
export async function toolFileFacts({ path }) {
  let abs;
  try { ({ abs } = await inside(path, { mustExist: true, tool: "read" })); }
  catch (e) { if (e instanceof ToolError && /^no such file/i.test(String(e.message || ""))) fail("there is no file at " + String(path)); throw e; }
  // (Its real path, links followed: the desktop app opens only that, and refuses a link put there later.)
  try { abs = await realpath(abs); } catch { fail("there is no file at " + String(path)); }
  let st;
  try { st = await stat(abs); } catch { fail("there is no file at " + String(path)); }
  if (st.isDirectory()) fail(String(path) + " is a folder, not a file");
  if (!st.isFile()) fail(String(path) + " is not a regular file");
  const name = abs.split(sep).pop();
  let pages = 0;
  if (/\.pdf$/i.test(name) && st.size > 0 && st.size <= SENT_PAGES_MAX) {
    try { const m = (await readFile(abs)).toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g); pages = m ? m.length : 0; } catch { pages = 0; }
  }
  return JSON.stringify({ path: abs, name, size: st.size, ...(pages ? { pages } : {}) });
}

/**
 * A TOOL'S FAILURE AS CODER IS TOLD IT: "error: " and its words, the first ERROR_LINE_MAX characters; a search's (coder-search.mjs's
 * SearchError, `long`) the first 4,000; a page fetch's own (coder-webfetch.mjs's requestError, `whole`: Claude Code's texts,
 * such as its words for a host that does not resolve or one the network list blocks, which name the host) all of it.
 * (1,200, not 600: the refusal of a file that is not text is about 750 with its name, and lost its end. 2026-12-22.)
 */
const ERROR_LINE_MAX = 1200;
export const errorLine = (e) => { const m = String((e && e.message) || e); return "error: " + (e && e.whole === true ? m : m.slice(0, e && e.long === true ? 4000 : ERROR_LINE_MAX)); };

/**
 * THE TITLES OF A WEB SEARCH'S LINKS (Claude Code's WebSearch "returns result titles and URLs"; Grok's search gives addresses
 * only; 2026-11-23, coder-websearch.mjs withTitles): the start of each page (64 KB at most, 5 seconds each, side by side),
 * through the chat's network gate when its list is on, never to a private address; its <title>, or nothing. `{ url: title }`.
 */
export const TITLE_BYTES = 65_536, TITLE_MS = 5_000, TITLE_HOPS = 5;
export async function toolPageTitles({ urls = [] } = {}, { get = null } = {}) {
  const { titleOf, TITLES_MAX } = await import("./coder-websearch.mjs");
  const { blockedFetchHost, bodyText } = await import("./coder-webfetch.mjs");
  const list = (Array.isArray(urls) ? urls : []).filter((u) => typeof u === "string" && /^https?:\/\/\S+$/i.test(u) && u.length <= 2048).slice(0, TITLES_MAX);
  // (A page that moves (http to https, a bare host to www, a short link) is followed, at most TITLE_HOPS times: live test of
  // the parameters tab, 2026-11-24, most links kept their address as their title, since a redirect was taken as no title.)
  const one = (url, hops = 0) => new Promise((done) => {
    let u;
    try { u = new URL(url); } catch { return done(""); }
    if (!/^https?:$/.test(u.protocol)) return done("");
    // (A site on the blocked list is not opened for its title, nor followed to on a redirect: coder-webfetch.mjs.)
    if (blockedFetchHost(u.hostname)) return done("");
    let over = false, req = null;
    const timer = setTimeout(() => { over = true; try { if (req) req.destroy(); } catch { /* gone */ } done(""); }, TITLE_MS);
    const finish = (t) => { if (over) return; over = true; clearTimeout(timer); try { if (req) req.destroy(); } catch { /* gone */ } done(t); };
    const onRes = (res) => {
      const to = res.headers && res.headers.location;
      if (res.statusCode >= 300 && res.statusCode < 400 && typeof to === "string" && to && hops < TITLE_HOPS) {
        let next = "";
        try { next = new URL(to, u).href; } catch { next = ""; }
        if (over) return;
        over = true; clearTimeout(timer); try { if (req) req.destroy(); } catch { /* gone */ }
        return next ? one(next, hops + 1).then(done) : done("");
      }
      if (res.statusCode < 200 || res.statusCode >= 300 || !/html/i.test(String(res.headers["content-type"] || ""))) return finish("");
      const chunks = []; let size = 0; const read = () => titleOf(bodyText(Buffer.concat(chunks), String(res.headers["content-type"] || "")));
      res.on("data", (c) => { size += c.length; chunks.push(c); const t = read(); if (t || size >= TITLE_BYTES) finish(t); });
      res.on("end", () => finish(read()));
      res.on("error", () => finish(""));
    };
    const headers = { "user-agent": WEBFETCH_UA_FOR_TITLES, accept: "text/html" };
    try {
      if (typeof get === "function") { req = get(u, headers, onRes); }
      else {
        if (isIP(u.hostname.replace(/^\[|\]$/g, "")) && privateAddress(u.hostname.replace(/^\[|\]$/g, ""))) return finish("");
        const px = viaProxy(u);
        const mod = u.protocol === "https:" ? https : http;
        req = px && px.path ? http.request({ ...px, method: "GET", headers: { ...headers, ...px.headers } }, onRes) : mod.request(u, { method: "GET", headers, ...(px || { lookup: safeLookup }) }, onRes);
        req.end();
      }
      if (req && typeof req.on === "function") req.on("error", () => finish(""));
    } catch { finish(""); }
  });
  const got = await Promise.all(list.map((x) => one(x)));
  const out = {};
  list.forEach((u, i) => { if (got[i]) out[u] = got[i]; });
  return JSON.stringify(out);
}
const WEBFETCH_UA_FOR_TITLES = "Coder-User (gofarther.dev; +https://gofarther.dev/)";

// WHERE A WRITE WOULD LAND, ASKED BEFORE ITS CARD (owner, 2026-12-14: "make it one pop up"). A write, an edit or a notebook
// edit whose path lands outside the chat's folders (by its own path, or through a link in the folder) showed two cards: the
// normal one ("Make this file in this chat's folder?"), then, once the tool had refused it, the outside one. Claude Code
// resolves the link before it asks, and asks once, naming where the write lands. Coder's loop asks this first, with the same
// check the tool makes (`inside`, never with the owner's `outside`), and shows only the outside card when it lands outside.
// Nothing is written here. "is" or "leads" (outside, by its own path or through a link), "inside", or "other" (the tool
// would refuse it another way, and says so when it runs).
async function toolWhere({ path, tool } = {}) {
  const t = ["write", "edit", "notebook_edit"].includes(tool) ? tool : "write";
  const was = OUTSIDE_OK;
  OUTSIDE_OK = false;
  try { await inside(String(path ?? ""), { tool: t }); return "inside"; }
  catch (e) {
    if (!(e instanceof ToolError)) throw e;
    const m = /^that path (is|leads) outside the project\b/.exec(String(e.message || ""));
    return m ? m[1] : "other";
  } finally { OUTSIDE_OK = was; }
}

// A WORKFLOW SCRIPT, ONE PASS (Claude Code's Workflow, 2026-11-23; coder-agents.mjs): run here, as `dev`, never in Coder's service.
async function toolWorkflowStep(args) { return JSON.stringify(await workflowStep(args)); }
export const TOOLS = { where: toolWhere, page_file: toolPageFile, save_file: toolSaveFile, save_upload: toolSaveUpload, save_at: toolSaveAt, send_file: toolSendFile, file_facts: toolFileFacts, ps_parse: toolPsParse, save_picture: toolSavePicture, fit_picture: toolFitPicture, lsp: toolLsp, lsp_file: toolLspFile, lsp_take: toolLspTake, read: toolRead, write: toolWrite, edit: toolEdit, notebook_edit: toolNotebookEdit, file_check: toolFileCheck, grep: toolGrep, glob: toolGlob, web_fetch: toolWebFetch, mtimes: toolMtimes, listing: toolListing, changed: toolChanged, seen: toolSeen, snap: toolSnap, snapdiff: toolSnapDiff, http_hook: toolHttpHook, stamps: toolStamps, ws_watch: toolWsWatch, workflow_step: toolWorkflowStep, page_titles: toolPageTitles };

// Run as a command: node coder-tools.mjs <base64 of {"tool": ..., "args": {...}}>
// (isMain: the old check, import.meta.url against "file://" + the path, never matched a path with a space, so in the
// installed app "Go Farther" every file tool printed nothing and stopped. 2026-12-04.)
if (isMain(import.meta.url)) {
  dropOwnNodeEnv();
  (async () => {
    let req;
    const arg = String(process.argv[2] || "");
    try {
      if (arg.startsWith("@")) { const f = arg.slice(1); req = JSON.parse(await readFile(f, "utf8")); await unlink(f).catch(() => {}); }
      else req = JSON.parse(Buffer.from(arg, "base64").toString("utf8"));
    } catch { req = null; }
    const fn = req && TOOLS[req.tool];
    OUTSIDE_OK = !!req && req.outside === true;
    // Exits once all of it is written: a pipe takes a big answer (a picture) in parts, and exiting at once cut it off.
    const say = (text, code) => process.stdout.write(text, () => process.exit(code));
    if (!fn) return say("error: unknown tool", 2);
    let text;
    // (A tool with a result object for the hooks returns { text, facts }: printedAnswer.)
    // (`ctx`: what Coder's loop adds for a tool, Grep's and Glob's settings and the owner's Read deny rules. A search's
    // failure is told whole, in Claude Code's words, ripgrep's own message in it: coder-search.mjs's SearchError.)
    try { text = printedAnswer(await fn(req.args || {}, req.ctx || {})); }
    catch (e) { return say(errorLine(e), 1); }
    say(text, 0);
  })();
}
