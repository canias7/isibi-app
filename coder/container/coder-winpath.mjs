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
/** Whether a path names a network place (UNC, WebDAV, or one behind a device prefix) or a device that is no plain path. */
export const winNetworkOrDevice = (p) => { const k = winPathKind(p).kind; return k === "network" || k === "device"; };
/** A device-prefixed drive path in Git Bash's spelling (`\\?\C:\Users\x` -> `/c/Users/x`), for the shell's checks; "" if not one. */
export function deviceDriveMsys(p) {
  const k = winPathKind(p);
  if (k.kind !== "drive") return "";
  const rest = k.path.slice(2).replace(/\\/g, "/").replace(/^\/*/, "");
  return "/" + k.path[0].toLowerCase() + (rest ? "/" + rest : "");
}
