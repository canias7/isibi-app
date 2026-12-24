// CAN THIS MACHINE MAKE THE SANDBOX A CHAT'S COMMANDS RUN IN? (2026-12-24.) Tried once for real, by the hub, inside the same
// walls a chat's service has (coder-hub.mjs): a sandbox that can't start would stop every command of every chat. Prints
// "yes", or why not.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sandboxBase, makeLower, makeUpper, startSandbox, sandboxWhy } from "./coder-sandbox.mjs";
import { makeRoom } from "./coder-room.mjs";

// (Only as a program: some checks load every file here.)
if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  let said = "";
  try {
    mkdirSync("/tmp/boxcheck", { recursive: true });
    if (!makeRoom()) said = "no network of its own";
    else if (!makeLower({ base: sandboxBase() })) said = sandboxWhy() || "no system to show";
    else {
      const up = makeUpper({ data: "/tmp/boxcheck", image: "check" }), box = up && (await startSandbox({ ...up }));
      said = box ? "yes" : sandboxWhy() || "it did not start";
      if (box) box.stop();
    }
  } catch (e) { said = String((e && e.message) || e); }
  console.log(said.replace(/\s+/g, " ").slice(0, 300));
  process.exit(0);
}
