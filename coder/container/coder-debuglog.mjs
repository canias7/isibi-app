// A CHAT'S DEBUG LOG ON THIS COMPUTER (2026-12-15, the owner approved it; the reference's /debug: "Enable debug logging for
// the current session and troubleshoot issues by reading the session debug log. Debug logging is off by default ... so running
// /debug mid-session starts capturing logs from that point forward"; its ~/.claude/directory's "debug/: Per-session debug logs,
// written while debug logging is on", at "~/.claude/debug/<session-id>.txt").
//
//   - Coder's own name: ~/.coder/debug/<chat id>.txt, on the person's computer only (never sent anywhere by Coder).
//   - Off until /debug: the chat's first /debug makes the file (a line that says logging is on), and from then on every turn
//     of that chat adds to it: when a turn starts and ends, each model request's time and tokens, each step's tool, exit and
//     time, errors and warnings, and connector failures. Deleting the file turns it off again.
//   - Never secrets: every line goes through coder-mcperr.mjs's redact (key-shaped values, credential headers and fields, a web
//     address's login) and any values the turn knows are secret; no message text, no command output, no file contents.
//   - Its size is kept down: a line is at most LINE_MAX characters; past FILE_MAX bytes the file moves to <chat id>.1.txt
//     (an older .1 is replaced) and a fresh one starts; the folder keeps at most KEEP_FILES logs, the oldest removed first.
import { appendFileSync, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { redact } from "./coder-mcperr.mjs";

export const DEBUG_DIR = ".coder/debug";
export const LINE_MAX = 2_000, FILE_MAX = 1_000_000, KEEP_FILES = 40;
const CHAT = /^[A-Za-z0-9_-]{1,80}$/;

/** The chat's log file (and its rotated copy), or "" for a name that can't be a chat's. */
export function debugLogPath(home, chat) { return home && CHAT.test(String(chat || "")) ? join(home, DEBUG_DIR, String(chat) + ".txt") : ""; }
const olderPath = (file) => file.replace(/\.txt$/, ".1.txt");
/** Whether /debug turned logging on for this chat (its log file is there). */
export function debugOn(home, chat) { const f = debugLogPath(home, chat); return !!f && existsSync(f); }
/** A /debug message: "/debug" alone or with a description. */
export const isDebugCommand = (text) => /^\/debug(?:\s|$)/i.test(String(text || "").trim());

/** One line, its secrets hidden, on one line, cut to LINE_MAX. */
export function debugLineText(kind, text, secrets = [], at = new Date()) {
  const t = redact(String(text == null ? "" : text), secrets).replace(/\r?\n/g, " ⏎ ").replace(/\s+/g, " ").trim();
  const line = at.toISOString() + " [" + String(kind || "info").replace(/[^a-z-]/gi, "").slice(0, 20) + "] " + t;
  return line.length > LINE_MAX ? line.slice(0, LINE_MAX - 1) + "…" : line;
}

/** The oldest logs past KEEP_FILES, removed (newest kept, by when each was last written). */
export function pruneDebugLogs(home, keep = KEEP_FILES) {
  const dir = join(home, DEBUG_DIR);
  let files = [];
  try { files = readdirSync(dir).filter((f) => f.endsWith(".txt")).map((f) => { try { return { f, at: statSync(join(dir, f)).mtimeMs }; } catch { return null; } }).filter(Boolean); } catch { return 0; }
  files.sort((a, b) => b.at - a.at);
  let n = 0;
  for (const x of files.slice(Math.max(0, keep))) { try { unlinkSync(join(dir, x.f)); n++; } catch { /* in use or gone */ } }
  return n;
}

/** /debug: turns the chat's log on (made with its first line), or says it was on already. → { file, started }. */
export function startDebugLog(home, chat, { now = () => new Date() } = {}) {
  const file = debugLogPath(home, chat);
  if (!file) return { file: "", started: false };
  if (existsSync(file)) return { file, started: false };
  mkdirSync(join(home, DEBUG_DIR), { recursive: true, mode: 0o700 });
  writeFileSync(file, debugLineText("debug", "Debug logging on for chat " + chat + " (/debug). Coder writes this chat's turns, model requests, steps, errors and connector failures here from now on.", [], now()) + "\n", { mode: 0o600 });
  pruneDebugLogs(home);
  return { file, started: true };
}

/** Adds lines to the chat's log, moving it to .1.txt first when it would pass FILE_MAX. Never throws. */
export function appendDebug(file, lines) {
  if (!file || !lines.length) return false;
  try {
    const text = lines.join("\n") + "\n";
    let size = 0;
    try { size = statSync(file).size; } catch { return false; }
    if (size + Buffer.byteLength(text) > FILE_MAX) { try { renameSync(file, olderPath(file)); } catch { /* the next write tries again */ } writeFileSync(file, debugLineText("debug", "Log continued; the earlier part is in " + olderPath(file).split(/[\\/]/).pop()) + "\n", { mode: 0o600 }); }
    appendFileSync(file, text, { mode: 0o600 });
    return true;
  } catch { return false; }
}

/**
 * A TURN'S LOGGER, or null when the chat's logging is off. `event(e)` takes the turn's events (steps and their results, errors,
 * warnings, connector notes), `send(fn)` wraps its model requests, `line(kind, text)` adds one, `end(status)` closes the turn.
 * `secrets`: values the turn knows are secret, hidden wherever they appear.
 */
export function turnDebugLog(home, chat, { secrets = [], now = () => new Date(), clock = () => Date.now() } = {}) {
  if (!debugOn(home, chat)) return null;
  const file = debugLogPath(home, chat);
  const started = clock(), steps = new Map();
  let requests = 0;
  const put = (kind, text) => appendDebug(file, [debugLineText(kind, text, secrets, now())]);
  const secs = (ms) => (Math.max(0, ms) / 1000).toFixed(2) + "s";
  return {
    file,
    line: put,
    event(e) {
      if (!e || typeof e !== "object") return;
      try {
        if (e.type === "bash" && e.id) { steps.set(String(e.id), { at: clock(), tool: String(e.tool || "bash"), what: String(e.desc || e.command || "").slice(0, 200) }); return; }
        if (e.type === "result" && e.id && steps.has(String(e.id))) {
          const s = steps.get(String(e.id)); steps.delete(String(e.id));
          const code = Number.isFinite(Number(e.code)) ? Number(e.code) : 0;
          put(code === 0 ? "step" : s.tool === "connector" || /^mcp__/.test(s.tool) ? "connector" : "step", s.tool + " · " + s.what + " · exit " + code + " · " + secs(clock() - s.at) + (code !== 0 && e.output ? " · " + String(e.output).slice(0, 300) : ""));
          return;
        }
        if (e.type === "error") { put("error", e.text); return; }
        if (e.type === "note" && e.warn) { put(/connector|MCP|server/i.test(String(e.text || "")) ? "connector" : "warn", e.text); return; }
        if (e.type === "stopped") put("turn", "stopped by the owner");
      } catch { /* the log never costs the turn */ }
    },
    send(fn) {
      if (typeof fn !== "function") return fn;
      return async (...args) => {
        const n = ++requests, t0 = clock();
        try {
          const r = await fn(...args);
          const u = r && r.usage ? r.usage : {};
          const calls = r && r.message && Array.isArray(r.message.tool_calls) ? r.message.tool_calls.length : 0;
          put("model", "request " + n + " · " + secs(clock() - t0) + " · in " + (Number(u.in) || 0) + " · out " + (Number(u.out) || 0) + " tokens" + (calls ? " · " + calls + " tool call" + (calls === 1 ? "" : "s") : ""));
          return r;
        } catch (err) {
          put("error", "model request " + n + " failed after " + secs(clock() - t0) + ": " + String((err && err.message) || err).slice(0, 500));
          throw err;
        }
      };
    },
    end(status) { put("turn", "end · " + String(status || "done") + " · " + secs(clock() - started) + " · " + requests + " model request" + (requests === 1 ? "" : "s")); },
  };
}
