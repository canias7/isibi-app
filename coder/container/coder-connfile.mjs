// A FILE SENT FROM THIS COMPUTER TO A CONNECTOR (2026-12-19; Claude Code's mcp.md, "Approve files sent to a connector"):
//   "You see a permission prompt before the first file transfer from your computer to each connector other than Google
//   Drive, Gmail, and Microsoft 365, even in auto or bypassPermissions mode. In dontAsk mode, that transfer fails, so approve
//   it in another permission mode. Any other file you send can go without a prompt, as your permission mode and rules allow.
//   That includes files sent in later sessions on the same computer, and every upload to Google Drive, Gmail, and Microsoft
//   365."
// What counts as a file sent here: a connector tool call (mcp__<server>__<tool>) in a local chat whose input names a file that
// is on this computer: a string argument, at any depth of the input, that is a file:// address or a path (absolute, ~/…, or
// relative to the chat's folder, with a folder separator or a file extension) of an existing regular file. Coder has no
// upload channel of its own, so a path a connector is handed is how a local file reaches it.
// Remembered per connector on this computer, as Claude Code's (~/.coder/connector-files.json), once the person says Send.
// The owner's switch (2026-12-19, "Yes, add a setting for it. To ask or not ask"): Permissions, Connectors, "Ask before
// sending a file to a connector", on by default; off, no asking, and the connector's own permissions still apply.
import { readFileSync, writeFileSync, mkdirSync, statSync, renameSync } from "node:fs";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";

/** The Permissions page's key for the switch (in the tool choices, like guardAll): "off" turns the asking off. */
export const CONN_FILE_ASK = "connFileAsk";
/** Claude Code's three connectors that "use their own file tools instead": never asked about. */
export const OWN_FILE_TOOLS = Object.freeze(["Google Drive", "Gmail", "Microsoft 365"]);
const OWN_RE = /^(?:google[\s_-]*drive|gmail|microsoft[\s_-]*365)$/i;
/** Whether a connector (by its name as shown, or its server's key) is one of those three. */
export const ownFileTools = (...names) => names.some((n) => typeof n === "string" && OWN_RE.test(n.trim()));

const MAX_STRINGS = 300, MAX_DEPTH = 8, MAX_LEN = 4096;
/** Whether a string looks like a path worth checking on disk (not a sentence, a web address or a bare word). */
function pathLike(s) {
  if (!s || s.length > MAX_LEN || /[\n\r\0]/.test(s)) return false;
  if (/^file:\/\//i.test(s)) return true;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return false;
  if (s.startsWith("~/") || s.startsWith("/") || s.startsWith("./") || s.startsWith("../") || /^[A-Za-z]:[\\/]/.test(s) || s.startsWith("\\\\")) return true;
  return /[\\/]/.test(s) || /\.[A-Za-z0-9]{1,10}$/.test(s);
}

/**
 * THE LOCAL FILES A CONNECTOR CALL'S INPUT NAMES: [{ name, full }], each once, in the order met. `full(p)`: the path in full,
 * as Coder's file tools take it (~ and the chat's folder); `isFile(full)`: whether it is a regular file on this computer.
 */
export function localFilesIn(args, { full = (p) => p, isFile = fileThere } = {}) {
  const out = [], seen = new Set();
  let n = 0;
  const walk = (v, depth) => {
    if (n >= MAX_STRINGS || depth > MAX_DEPTH) return;
    if (typeof v === "string") {
      n++;
      const s = v.trim();
      if (!pathLike(s)) return;
      let p = s;
      if (/^file:\/\//i.test(s)) { try { p = fileURLToPath(s); } catch { return; } }
      let f = "";
      try { f = full(p); } catch { f = ""; }
      if (!f || seen.has(f) || !isFile(f)) return;
      seen.add(f);
      out.push({ name: basename(f.replace(/\\/g, "/")) || f, full: f });
      return;
    }
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    if (v && typeof v === "object") for (const x of Object.values(v)) walk(x, depth + 1);
  };
  walk(args, 0);
  return out;
}
/** A regular file (a folder or a missing path is not). */
export function fileThere(p) { try { return statSync(p).isFile(); } catch { return false; } }

/** Where this computer remembers the connectors the person said Send to. */
export const approvalsPath = (home) => join(String(home || ""), ".coder", "connector-files.json");
/** The connectors already approved on this computer (their keys). */
export function approvedConnectors(home) {
  if (!home) return new Set();
  try { const j = JSON.parse(readFileSync(approvalsPath(home), "utf8")); return new Set(Array.isArray(j && j.approved) ? j.approved.filter((x) => typeof x === "string" && x).slice(0, 500) : []); } catch { return new Set(); }
}
/** Remember one more (best effort: a file that can't be written leaves it remembered for this run only). */
export function rememberConnector(home, key) {
  if (!home || !key) return false;
  const now = approvedConnectors(home);
  if (now.has(key)) return true;
  now.add(key);
  try {
    mkdirSync(join(String(home), ".coder"), { recursive: true });
    const f = approvalsPath(home), tmp = f + ".tmp" + process.pid;
    writeFileSync(tmp, JSON.stringify({ approved: [...now] }, null, 2) + "\n");
    renameSync(tmp, f);
    return true;
  } catch { return false; }
}

/** The card's question, in the brief's words: "Send `<file name>` to <connector>?". */
export const fileAskLine = (files, connector) => "Send " + (files.length === 1 ? "`" + files[0].name + "`" : files.slice(0, 3).map((f) => "`" + f.name + "`").join(", ") + (files.length > 3 ? " and " + (files.length - 3) + " more" : "")) + " to " + connector + "?";
const names = (files) => files.map((f) => f.name).slice(0, 5).join(", ");
/** What Coder is told when the person says Don't send. */
export const fileRefused = (files, connector) => "Not sent: the owner chose not to send " + names(files) + " from their computer to " + connector + ". The call did not run. Don't try to send the file another way; ask the owner what they want instead.";
/** What Coder is told where no one can answer (a scheduled run, a run with nobody at the chat, or dontAsk). */
export const fileNoOne = (files, connector) => "Not sent: the first file sent from this computer to " + connector + " needs the owner's OK, and no one is here to give it (" + names(files) + "). The call did not run. Tell the owner, so they can send it from a chat where they can answer.";
