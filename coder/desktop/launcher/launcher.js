// THE OPEN-THE-APP HELPER (owner, 2026-12-10): lets the phone app open the desktop app when the computer is on but the app
// is fully closed. On only with "Let my phone open the app" (Settings, Remote Control); off by default.
//
// Run at login by the system (Mac: a LaunchAgent; Windows: a Startup entry; Linux: an autostart entry), as plain Node with
// the app's own program (ELECTRON_RUN_AS_NODE=1): no window, no tray, almost no memory. It only connects OUT, to Coder's
// server, every 2 minutes, with its own narrow secret, which can do nothing but this: POST /api/coder/remote/launcher with
// { installId } (heartbeat; the answer says whether the phone asked to open the app) or { installId, ack } (done).
// It runs no commands, reads no files but its own settings, and carries no messages. On "open" it starts the app with
// --hidden (the app's single-instance lock makes a second start a no-op) and acks.
//
// Its settings: the JSON file named on its command line (launcher.json in the app's data folder, readable only by this
// user): { server, installId, credential, exe, args }. When that file is gone, or the server says the secret was turned
// off, the helper exits.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const POLL_MS = 120_000;
const MAX_BACKOFF_MS = 10 * 60_000;

function readConfig(file) {
  try {
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!c || typeof c.server !== "string" || !/^https?:\/\//.test(c.server) || !/^[a-f0-9]{32}$/.test(String(c.installId || "")) || typeof c.credential !== "string" || typeof c.exe !== "string") return null;
    return c;
  } catch { return null; }
}

/** Start the desktop app, hidden, as its own process (not a child of this one). */
function openApp(c, spawnFn = spawn) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = Array.isArray(c.args) ? c.args.map(String) : ["--hidden"];
  const p = spawnFn(c.exe, args, { detached: true, stdio: "ignore", windowsHide: true, env });
  if (p && typeof p.unref === "function") p.unref();
  if (p && typeof p.on === "function") p.on("error", () => {});
}

/**
 * One round: heartbeat, and on a pending "open" start the app and ack it. -> { wait, stop }.
 * (Exported for tests: fetchFn and spawnFn are faked there.)
 */
async function tick({ file, fetchFn = fetch, spawnFn = spawn, state = { fails: 0 } }) {
  const c = readConfig(file);
  if (!c) return { stop: "no settings" };
  const post = (body) => fetchFn(c.server.replace(/\/+$/, "") + "/api/coder/remote/launcher", {
    method: "POST", headers: { "content-type": "application/json", "x-coder-launcher": c.credential }, body: JSON.stringify(body),
  });
  let r, j = {};
  try { r = await post({ installId: c.installId }); j = await r.json().catch(() => ({})); } catch { r = null; }
  if (r && r.status === 401) return { stop: "turned off" };
  if (!r || !r.ok) { state.fails = Math.min(state.fails + 1, 8); return { wait: Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** state.fails) }; }
  state.fails = 0;
  // ONLY "open": nothing else the server could say is acted on.
  if (j.open && j.open.kind === "open" && typeof j.open.id === "string") {
    openApp(c, spawnFn);
    try { await post({ installId: c.installId, ack: j.open.id }); } catch { /* the request goes stale in 5 minutes */ }
  }
  const wait = Number(j.poll);
  return { wait: wait >= 10_000 && wait <= 600_000 ? wait : POLL_MS };
}

async function run(file) {
  try { fs.writeFileSync(path.join(path.dirname(file), "launcher.pid"), String(process.pid)); } catch { /* fine */ }
  const state = { fails: 0 };
  for (;;) {
    const r = await tick({ file, state });
    if (r.stop) process.exit(0);
    await new Promise((ok) => setTimeout(ok, r.wait));
  }
}

if (require.main === module) run(process.argv[2] || "");

module.exports = { tick, openApp, readConfig, POLL_MS };
