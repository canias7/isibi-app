// Delete data on this computer: the folders Mate may always use are trusted folders too, and a file put aside because it was damaged
// holds the same things as the file it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url), { wipePlan, runWipe, USER_DATA } = require("../wipe.js"), { readKept } = require("../keep-file.js");
const room = (t) => { const d = mkdtempSync(join(tmpdir(), "h19-wipe-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test("H19 delete data takes Mate's always-allowed folders, damaged copies and half-written files; the browser's sign-ins and their list stay together", (t) => {
  const ud = room(t), home = room(t), put = (n) => writeFileSync(join(ud, n), "[1");
  for (const n of ["gloopy-folders.json", "local-folders.json", "waiting-messages.json", "kept-modes.json", "scheduled-tasks.json"]) { put(n); assert.equal(readKept(join(ud, n)), null); assert.ok(existsSync(join(ud, n + ".damaged")), n); put(n); put(n + ".part"); }
  for (const n of ["account.bin", "background.json", "gloopy-signins.json", "look.json"]) put(n);
  const plan = wipePlan({ userData: ud, home }); runWipe(plan);
  assert.deepEqual(readdirSync(ud).sort(), ["account.bin", "background.json", "gloopy-signins.json", "look.json"]);
  assert.equal(new Set(plan.items.map((x) => x.path)).size, plan.items.length, "each once");
});

test("H19 every file the app keeps in its data folder is either deleted or said to stay", () => {
  const D = join(import.meta.dirname, ".."), named = new Set(), src = readdirSync(D).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(D, f), "utf8")).join("\n");
  for (const m of src.matchAll(/getPath\("userData"\), (?:ONE \? )?"([a-z-]+\.(?:json|bin))"/g)) named.add(m[1]);
  assert.ok(named.size > 15);
  const goes = new Set(USER_DATA.map(([n]) => n)), stays = new Set(["account.bin", "desktop-install.json", "look.json", "whats-new.json", "remote.json", "gloopy-signins.json", "one-view.json", "background.json", "gloopy-local.json"]);
  assert.deepEqual([...named].filter((n) => !goes.has(n) && !stays.has(n)), []);
});
