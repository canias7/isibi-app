/**
 * WINDOWS PATH SPELLINGS (owner, 2026-12-19; Claude Code's permissions docs, "Network paths", its security docs' WebDAV
 * warning, and its changelog 2.1.233, 2.1.234 and 2.1.292): one place that tells what kind of place a Windows path names,
 * so the file tools and the shell checks read it the same way.
 *
 * - A NETWORK path can reach another computer: a UNC path `\\server\share\f` or `//server/share/f`; the same behind the
 *   device prefixes, `\\?\UNC\server\share`, `\\.\UNC\…`, `\??\UNC\…`, `//?/UNC/…`; `\\?\GLOBALROOT\Device\Mup\…` and
 *   `\Device\Mup\…`; and the WebDAV spellings, which are UNC paths whose host carries `@SSL`, `@SSL@443` or `@80`, as in
 *   `\\host@SSL\DavWWWRoot\f` or `//host@SSL/f`. Looking one up can contact that host, and on Windows send it the
 *   person's credentials.
 * - A DRIVE path behind a device prefix (`\\?\C:\x`, `\??\C:\x`, `\\.\C:\x`, `//?/C:/x`) is the plain drive path `C:\x`;
 *   it is read as that one before any other check, so a protected file or a drive root is seen for what it is.
 * - Any other DEVICE path (`\\.\pipe\x`, `\\?\Volume{…}\x`, `\??\PhysicalDrive0`) names something that is not a plain
 *   file path; it is treated like a network path: asked first.
 */
const PREFIX = /^(?:[\\/]{2}[?.][\\/]|\\\?\?[\\/])/;
const UNC_AFTER = /^UNC(?:[\\/]|$)/i;
const MUP = /^(?:GLOBALROOT[\\/])?Device[\\/]Mup(?:[\\/]|$)/i;
const DRIVE = /^[A-Za-z]:(?:[\\/]|$)/;

/** The kind of a path: "network", "drive" (a device-prefixed drive path), "device", or "" (an ordinary path); `path` is
 * the path to check from then on (the plain drive path for "drive", the `\\server\…` spelling for a network one). */
export function winPathKind(p) {
  const s = String(p ?? "").trim();
  const m = PREFIX.exec(s);
  if (m) {
    const rest = s.slice(m[0].length);
    if (UNC_AFTER.test(rest)) return { kind: "network", path: "\\\\" + rest.slice(4) };
    if (MUP.test(rest)) return { kind: "network", path: "\\\\" + rest.replace(MUP, "") };
    if (DRIVE.test(rest)) return { kind: "drive", path: rest };
    return { kind: "device", path: s };
  }
  if (/^\\Device\\Mup(?:\\|$)/i.test(s)) return { kind: "network", path: "\\\\" + s.slice(12) };
  // Two slashes of either kind, then a host (a WebDAV host `host@SSL@443` among them).
  if (/^[\\/]{2}[^\\/\s]/.test(s)) return { kind: "network", path: s };
  return { kind: "", path: s };
}
/** A device-prefixed drive path as the plain drive path (`\\?\C:\x` -> `C:\x`); any other text as it is. */
export const plainWinPath = (p) => { if (typeof p !== "string") return p; const k = winPathKind(p); return k.kind === "drive" ? k.path : p; };
/**
 * A FILE TOOL'S PATH IN GIT BASH'S SPELLING ON WINDOWS (FC30, 2026-12-22; Claude Code opens `/c/Users/x` as `C:\Users\x`): `/d/a/x`,
 * as pwd and ls print it in Git Bash, is `D:\a\x`; it was read as a folder called d on the current drive ("no such file", and a
 * new file made there). Any other path, and every path elsewhere, as it is.
 */
export const gitBashPath = (p, win = process.platform === "win32") => { const m = win && typeof p === "string" ? /^\/(?:cygdrive\/)?([A-Za-z])(?:\/(.*))?$/s.exec(p) : null; return m ? m[1].toUpperCase() + ":\\" + String(m[2] || "").replace(/\//g, "\\") : p; };
/** Whether a path names a network place (UNC, WebDAV, or one behind a device prefix) or a device that is no plain path. */
export const winNetworkOrDevice = (p) => { const k = winPathKind(p).kind; return k === "network" || k === "device"; };
/** A device-prefixed drive path in Git Bash's spelling (`\\?\C:\Users\x` -> `/c/Users/x`), for the shell's checks; "" if not one. */
export function deviceDriveMsys(p) {
  const k = winPathKind(p);
  if (k.kind !== "drive") return "";
  const rest = k.path.slice(2).replace(/\\/g, "/").replace(/^\/*/, "");
  return "/" + k.path[0].toLowerCase() + (rest ? "/" + rest : "");
}
/**
 * A DRIVE PATH IN GIT BASH'S SPELLING (2026-12-19): `C:\Users\x`, `C:/Users/x`, `C:` and the device-prefixed forms
 * (`\\?\C:\x`) as `/c/Users/x`, the drive letter made small; "" for any other path. Claude Code reads an absolute drive path
 * as that place on the drive, never as a name inside the working folder.
 */
export function driveMsys(p) {
  const s = plainWinPath(String(p ?? "").trim());
  const m = /^([A-Za-z]):(?:[\\/]+(.*))?$/s.exec(s);
  if (!m) return "";
  const parts = [];
  for (const seg of String(m[2] || "").split(/[\\/]+/)) { if (!seg || seg === ".") continue; if (seg === "..") parts.pop(); else parts.push(seg); }
  return "/" + m[1].toLowerCase() + (parts.length ? "/" + parts.join("/") : "");
}
/** Whether two names of one folder level are the same on Windows: letters in any case, or an 8.3 short name (`PROGRA~1`, `DEV~1`) for the long one. */
export function sameWinName(a, b) {
  if (String(a).toLowerCase() === String(b).toLowerCase()) return true;
  const short = (x, long) => { const m = /^([^~.]{1,6})~[0-9]+(?:\.[^.]{0,3})?$/.exec(x); return !!m && long.replace(/[\s.]/g, "").toUpperCase().startsWith(m[1].toUpperCase()) && long.toUpperCase() !== x.toUpperCase(); };
  return short(String(a), String(b)) || short(String(b), String(a));
}
/** The folders on a Windows drive whose removal is a critical one, as levels below the drive (Claude Code 2.1.84: "`C:\`, `C:\Windows`, etc."). */
export const WIN_CRITICAL = [["windows"], ["windows", "system32"], ["program files"], ["program files (x86)"], ["programdata"], ["users"], ["users", "public"]];
/** Whether a Git Bash drive path (`/c/…`) is the drive itself or one of its system folders, in any spelling (case, 8.3 names). */
export function winCriticalMsys(p) {
  const s = String(p ?? "").replace(/\/+$/, "");
  if (!/^\/[a-z](\/|$)/i.test(s)) return false;
  const t = s.split("/").filter(Boolean).slice(1);
  if (!t.length) return true;
  return WIN_CRITICAL.some((c) => t.length === c.length && c.every((x, k) => sameWinName(x, t[k])));
}
/**
 * A PATH AS A WINDOWS CHAT SHOWS IT (the owner, 2026-12-21: "switch the window way"): Coder's checks read a Windows path in
 * Git Bash's spelling, /d/a/proj/x, so that Git Bash's and PowerShell's paths match; a card, a refusal or a reason the person
 * reads names it as Windows does, D:\a\proj\x, as Claude Code's own cards do on Windows (its path check spells a Git Bash
 * path for Windows, cygpath -w, before it names it). Only when the chat's folders are Windows folders (`dirs`, a drive path
 * among them): on a Mac or Linux, /d/x is a folder called d. Any other path, as it is. Only what is shown changes.
 */
export function winShown(p, dirs) {
  if (typeof p !== "string" || !Array.isArray(dirs) || !dirs.some((d) => typeof d === "string" && driveMsys(d))) return p;
  const m = /^\/(?:cygdrive\/)?([A-Za-z])(?:\/(.*))?$/s.exec(p);
  return m ? m[1].toUpperCase() + ":\\" + String(m[2] || "").replace(/\/+/g, "\\") : p;
}
/**
 * A FULL PATH IN POSIX FORM, or "" for any other (2026-12-21, PW1): `/x` as it is; a Windows drive path, `D:\a\x` or `D:/a/x`,
 * as Git Bash spells it, `/d/a/x`, so a check that took only a path starting with "/" (the chat's plan file) works on
 * Windows too. Two spellings of one Windows file give the same text.
 */
export const posixFull = (p) => (typeof p !== "string" || !p ? "" : p.startsWith("/") ? p : driveMsys(p));

/** Whether `p` is a full path on Mac, Linux or Windows: `/x`, a drive path (`D:\x`, `D:/x`) or a network one (`\\server\x`). 2026-12-22, PSW1. */
export const isFullPath = (p) => typeof p === "string" && (p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) || /^\\\\[^\\]/.test(p));
/**
 * A PATH FROM THE FOLDER THAT HOLDS IT (2026-12-22, PSW1 and PSW2): `p` below `root` as "web/page.txt", always with "/"; "" for
 * the folder itself; null when it is not inside it. A Windows folder's paths match in any spelling (`D:\a`, `D:/a`, Git Bash's
 * `/d/a`) and any case, as Windows reads them; on a Mac or Linux, letter for letter.
 */
export function relInside(root, p) {
  if (typeof root !== "string" || typeof p !== "string" || !root || !p) return null;
  const win = driveMsys(root), net = !win && /^\\\\[^\\]/.test(root);
  const top = (win || (net ? root.replace(/\\/g, "/") : root)).replace(/\/+$/, "");
  const full = win ? driveMsys(p) || (p.startsWith("/") ? p : "") : net ? p.replace(/\\/g, "/") : p;
  const same = (a, b) => (win || net ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (same(full, top) || (full === "/" && !top)) return "";
  return same(full.slice(0, top.length + 1), top + "/") ? full.slice(top.length + 1) : null;
}
/** A Windows drive path with "/" (`D:\a\x` as `D:/a/x`), for a path put into a skill's commands, where Git Bash reads a \ as an escape; any other as it is. */
export const drivePathSlashed = (p) => (typeof p === "string" && /^[A-Za-z]:[\\/]/.test(p) ? p.replace(/\\/g, "/") : p);

/**
 * A NAME WINDOWS READS AS SOMETHING ELSE (2026-12-22), for the file tools' paths there, or "":
 * - a colon after the drive names a hidden stream of the file before it: "notes.txt:x" wrote where nobody looks, and
 *   ".npmrc::$DATA" is .npmrc itself under a name neither the protected files' list nor a deny rule knew;
 * - to write (`write`): a device's name (CON, NUL, COM1, with any ending too), or a name ending in a dot or a space, makes a file
 *   that Windows' own programs can neither open nor delete.
 */
export function winNameProblem(path, write = false) {
  const s = String(plainWinPath(String(path ?? "")) || path || "");
  if (winPathKind(s).kind === "device") return "";
  const parts = s.replace(/^[A-Za-z]:/, "").split(/[\\/]+/).filter((x) => x && x !== "." && x !== "..");
  const colon = parts.find((x) => x.includes(":"));
  if (colon) return "\"" + colon.slice(0, 200) + "\" has a colon: on Windows that names a hidden part of another file, so it is refused. Give the file's own name.";
  if (!write) return "";
  const dev = parts.find((x) => /^(con|prn|aux|nul|conin\$|conout\$|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])\s*(\..*)?$/i.test(x));
  if (dev) return "\"" + dev.slice(0, 200) + "\" is a name Windows keeps for a device, so no file or folder can have it. Choose another name.";
  const end = parts.find((x) => /[. ]$/.test(x));
  if (end) return "\"" + end.slice(0, 200) + "\" ends in a dot or a space, which Windows does not allow in a name. Choose a name without it.";
  return "";
}
