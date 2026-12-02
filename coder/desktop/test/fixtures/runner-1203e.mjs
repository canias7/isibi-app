// A stand-in runner for local-1203e.test.mjs, told how to behave by its folder's name: "slow" answers ready after 400 ms,
// "fails" says its start failed (as coder-local.mjs does when makeLocalRunner throws), "dies" prints a line and exits right
// after it is ready (the live test's first message: the runner was gone by the time /turn was sent).
import { basename } from "node:path";
const how = basename(process.cwd());
process.on("message", (m) => {
  if (m.type === "init") {
    if (how === "fails") return process.send({ type: "error", error: "not a folder" });
    if (how === "slow") return setTimeout(() => process.send({ type: "ready", folder: process.cwd(), shell: "bash" }), 400);
    process.send({ type: "ready", folder: process.cwd(), shell: "bash" });
    if (how === "dies") { console.error("TypeError: something broke"); setTimeout(() => process.exit(3), 20); }
    return;
  }
  if (m.type === "call") process.send({ type: "reply", id: m.id, status: 200, body: { ok: true, path: m.path } });
});
process.on("disconnect", () => process.exit(0));
