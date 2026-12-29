// THE CONNECTORS' FILES ON THIS COMPUTER, KEPT WHOLE (2026-12-29): ~/.coder.json, a folder's .mcp.json, the sign-ins and the
// choices. Each is written to a file beside it, which then takes its place, so a stop in the middle leaves the old one or the new
// one; one kept elsewhere and linked here stays a link; and two chats that change the same file take turns (each open chat has a
// runner of its own), so neither loses what the other wrote.
import { readFileSync, writeFileSync, mkdirSync, renameSync, realpathSync, statSync, chmodSync, unlinkSync, openSync, closeSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname } from "node:path";

/** A JSON file's text → its value. (A byte mark at its start, as some Windows programs write, is passed over.) Throws when it is not JSON. */
export const parseJson = (text) => JSON.parse(String(text).replace(/^\uFEFF/, ""));
const isObj = (j) => !!j && typeof j === "object" && !Array.isArray(j);
/** The object in a JSON file: {} when there is no file, null when what is there can't be read as one. */
export function readObj(file) {
  let text;
  try { text = readFileSync(file, "utf8"); } catch (e) { return e && e.code === "ENOENT" ? {} : null; }
  try { const j = parseJson(text); return isObj(j) ? j : null; } catch { return null; }
}

/** Writes `text` whole. `mode`: its rights; `keepMode`: a file already there keeps the rights it has. Throws when it can't. */
export function writeWhole(file, text, { mode = 0o600, keepMode = false } = {}) {
  let at = file, rights = mode;
  try { at = realpathSync(file); if (keepMode) rights = statSync(at).mode & 0o777; } catch { /* a new one */ }
  mkdirSync(dirname(at), { recursive: true, mode: 0o700 });
  const tmp = at + ".tmp-" + process.pid + randomBytes(3).toString("hex");
  try {
    writeFileSync(tmp, text, { mode: rights });
    if (keepMode && rights !== mode) try { chmodSync(tmp, rights); } catch { /* as the system gives it */ }
    try { renameSync(tmp, at); } catch (e) {
      // (Windows: a virus scanner may hold the old file for a moment. Then it is written in place.)
      if (!/^(EPERM|EACCES|EBUSY)$/.test(String(e && e.code))) throw e;
      writeFileSync(at, text, { mode: rights });
    }
  } finally { try { unlinkSync(tmp); } catch { /* it took its place */ } }
}

export const LOCK_WAIT_MS = 1000, LOCK_OLD_MS = 5000;
const pause = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* go on */ } };
/**
 * `fn()` while no other runner changes `file`: a small file beside it says it is taken. One left by a program that stopped is
 * passed over after LOCK_OLD_MS; when it can't be had in LOCK_WAIT_MS (or the folder takes no file), `fn` runs all the same.
 */
export function inTurn(file, fn) {
  const lock = file + ".lock", until = Date.now() + LOCK_WAIT_MS;
  let held = false;
  try { mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); } catch { /* fn says why */ }
  for (;;) {
    try { closeSync(openSync(lock, "wx", 0o600)); held = true; break; } catch (e) {
      if (!e || e.code !== "EEXIST" || Date.now() > until) break;
      try { if (Date.now() - statSync(lock).mtimeMs > LOCK_OLD_MS) { unlinkSync(lock); continue; } } catch { continue; }
      pause(5);
    }
  }
  try { return fn(); } finally { if (held) try { unlinkSync(lock); } catch { /* gone */ } }
}

/**
 * The same for something that waits (a sign-in's renewal): `fn()` once no other runner is at `name`. One left by a program that
 * stopped is passed over after `oldMs`; after that long `fn` runs all the same. 2026-12-29.
 */
export async function oneAtATime(name, fn, { oldMs = 20_000 } = {}) {
  const lock = name + ".lock", until = Date.now() + oldMs;
  let held = false;
  for (;;) {
    try { closeSync(openSync(lock, "wx", 0o600)); held = true; break; } catch (e) {
      if (!e || e.code !== "EEXIST" || Date.now() > until) break;
      try { if (Date.now() - statSync(lock).mtimeMs > oldMs) { unlinkSync(lock); continue; } } catch { continue; }
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  try { return await fn(); } finally { if (held) try { unlinkSync(lock); } catch { /* gone */ } }
}
