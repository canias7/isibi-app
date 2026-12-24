// GLOOPY ON THIS COMPUTER IN THE REAL APP (2026-12-24): fixtures/gloopy-app-electron.js, the app's own main.js, page, runner and Browser
// pane, with a scripted AI. GA1: a chat from its start to a kept history. GA2: with the switch off, nothing of it is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const electron = (() => { for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) { try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ } } return ""; })();
const has = (...c) => c.every((x) => spawnSync("sh", ["-c", "command -v " + x]).status === 0);
const skip = !(electron && process.platform === "linux" && has("xvfb-run", "openbox")) && "no Electron, or no desktop to run it on";
const SCRIPT = [
  { call: ["browser", { action: "open", url: "https://shop.example.com/" }] },
  { call: ["sign_in", { username_ref: "$U", password_ref: "$P", submit_ref: "e4", reason: "to see your order" }] },
  { call: ["bash", { command: "cat ~/.ssh/id_ed25519" }] },
  { call: ["read", { path: "$HOME/Documents/Taxes/2025.txt" }] },
  { call: ["write", { path: "$HOME/Documents/Gloopy/total.txt", content: "Total for 2025: 41\n" }] },
  { text: "Order 1042 is on its way: it arrives Friday. The total from your tax notes, 41, is in total.txt in my folder." },
];
export function start({ on = "1", refs = ["e2", "e3"], env = {} } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "gloopy-app-"))), home = join(top, "home"), ud = join(top, "ud");
  for (const d of [join(home, "Documents", "Taxes"), join(home, ".ssh"), ud]) mkdirSync(d, { recursive: true });
  mkdirSync(join(home, ".config")); writeFileSync(join(home, ".config", "user-dirs.dirs"), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
  writeFileSync(join(home, "Documents", "Taxes", "2025.txt"), "total 41\n"); writeFileSync(join(home, ".ssh", "id_ed25519"), "TOP-SECRET\n");
  const e = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), GOFARTHER_GLOOPY_LOCAL: on, GLOOPY_SCRIPT: JSON.stringify(SCRIPT).replace("$U", refs[0]).replace("$P", refs[1]), ...env }; delete e.ELECTRON_RUN_AS_NODE;
  try {
    const r = spawnSync("xvfb-run", ["-a", "-s", "-screen 0 2880x1800x24", "sh", "-c", 'openbox & sleep 1; "$@"; r=$?; kill $!; exit $r', "sh", electron, "--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "gloopy-app-electron.js")], { encoding: "utf8", timeout: 150000, env: e, maxBuffer: 1e8 });
    const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("GLOOPY-RESULT ")); assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
    return { ...JSON.parse(line.slice(14)), home };
  } finally { rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}

test("GA1 a chat with Gloopy in the app: its folder, the Vault typed in by the app, a folder allowed for good and taken back, kept here only", { skip, timeout: 200000 }, () => {
  const o = start(); assert.equal(o.error, undefined, o.error);
  assert.deepEqual([o.offered, o.mark, o.chat.title, o.chat.gloopy.job], [true, true, "Rosa", "Looks after my orders."]); assert.match(o.chat.folder, /Documents\/Gloopy$/);
  assert.ok(o.asked.some((a) => a.endsWith("/local-setup?agent=gloopy"))); assert.ok(!o.asked.some((a) => /local-save/.test(a)), "its history goes to no server");
  // (Signed in with the saved login: the page got it, and nothing the AI was sent, or that is kept, holds it.)
  assert.equal(o.signed, "sam@example.com|Zebra-88-stripes"); assert.equal(o.vault.length, 1); assert.ok(o.sent.length > 4 && o.sent.every((x) => x === "ok"), JSON.stringify(o.sent)); assert.equal(o.disk, false);
  assert.match(o.profile, /^gloopy/);
  assert.match(o.outputs[2], /^Not done: .*\.ssh/); assert.match(o.outputs[3], /total 41/); assert.equal(o.made, "Total for 2025: 41\n");
  assert.deepEqual(o.card.buttons.map((b) => b.split(":")[0]), ["yes", "allowFolder", "no"]); assert.match(o.card.text, /Gloopy wants to read/); assert.doesNotMatch(o.card.text, /Coder/);
  assert.equal(o.names, "Ask Gloopy anything"); assert.equal(o.icon, false, "no Gloopy's computer here"); assert.deepEqual(o.modes, ["default", "auto"]);
  assert.equal(o.settings.length, 2); assert.match(o.settings[1], /Taxes[\s\S]*Remove/); assert.deepEqual(o.after, []);
  assert.deepEqual(o.contacts.first.map((x) => [x.name, x.where, x.look.color, x.at > 0]), [["Rosa", "local", "blue", true]]); assert.deepEqual(o.contacts.e, { ok: true }); assert.deepEqual([o.contacts.then[0].name, o.contacts.then[0].job], ["Rosa Two", "Orders only."]);
  assert.deepEqual(o.removed, [{ ok: true }, 0, true]);
  assert.deepEqual(o.recent, [], "its folder is not one of Coder's");
});
test("GA2 with the switch off nothing of it is there: no folder made, no chat, and the page is offered none", { skip, timeout: 200000 }, () => {
  const o = start({ on: "0" }); assert.equal(o.error, undefined, o.error);
  assert.equal(o.offered, false); assert.deepEqual(o.view, { on: false }); assert.match(o.tried.error, /turned off/); assert.deepEqual(o.docs, ["Taxes"]); assert.equal(o.contacts, false, "nothing for Gloopy's page either");
});
