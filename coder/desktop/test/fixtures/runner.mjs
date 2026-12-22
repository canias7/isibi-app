// A stand-in runner for the desktop tests: the same IPC messages as coder/container/coder-local.mjs, and a "turn" that
// starts a long command (so Stop can be seen ending it too).
import { spawn } from "node:child_process";
let trusted = null;
process.on("message", (m) => {
  if (m.type === "trustedDirs") trusted = m.dirs;
  if (m.type === "init") return process.send({ type: "ready", folder: process.cwd(), shell: "bash" });
  if (m.type === "call") {
    if (m.path === "/turn") { const c = spawn(process.execPath, ["-e", "setTimeout(()=>{},60000)"], { stdio: "ignore" }); return process.send({ type: "reply", id: m.id, status: 200, body: { ok: true, child: c.pid, trusted } }); }
    process.send({ type: "reply", id: m.id, status: 200, body: { ok: true, trusted } });
  }
});
