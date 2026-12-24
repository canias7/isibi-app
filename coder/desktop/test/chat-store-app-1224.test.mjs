// THIS COMPUTER'S CHATS IN THE REAL APP (2026-12-24; chat-store.js, main.js local:chats, preload.js, public/coder.js): the app's own
// main.js in a real Electron with a home of its own (fixtures/one-view-electron.js, the case "chats"). A chat is made and saved
// through the page's bridge; the app is started again with Coder's server away, and the chat is in the list and opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const electron = (() => { for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) { try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ } } return ""; })();
const has = (...c) => c.every((x) => spawnSync("sh", ["-c", "command -v " + x]).status === 0);
const skip = !(electron && process.platform === "linux" && has("xvfb-run", "openbox")) && "no Electron, or no desktop to run it on";

test("CA1 a chat saved in the app is in files only this person can read, and opens after a restart with Coder's server away", { skip, timeout: 200000 }, () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "chat-app-"))), home = join(top, "home"), folder = join(top, "shop"), ud = join(top, "ud"); for (const d of [home, folder, ud]) mkdirSync(d);
  const start = (more) => {
    const e = { ...process.env, HOME: home, GOFARTHER_ONE_VIEW: "0", DESK_APP_CASE: "chats", CHATS_FOLDER: folder, ...more }; delete e.ELECTRON_RUN_AS_NODE;
    const r = spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1440x900x24", "sh", "-c", 'openbox & sleep 1; "$@"; r=$?; kill $!; exit $r', "sh", electron, "--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--user-data-dir=" + ud, join(here, "fixtures", "one-view-electron.js")], { encoding: "utf8", timeout: 90000, env: e });
    const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("ONE-RESULT ")); assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
    const o = JSON.parse(line.slice(11)); assert.equal(o.error, undefined, o.error + " " + (o.at || "")); return o;
  };
  try {
    const one = start({ CHATS_FIRST: "1" });
    assert.deepEqual([one.empty.chats, one.made.ok, one.saved.ok], [[], true, true], JSON.stringify([one.empty, one.made, one.saved]));
    assert.ok(one.bad.every((r) => r.ok !== true), JSON.stringify(one.bad)); assert.match(one.text, /Count the ZEBRA files/);
    const root = join(home, ".coder", "projects"), dir = join(root, readdirSync(root).find((d) => readdirSync(join(root, d)).includes("local-abcd1234.chat.json")));
    for (const f of [".chat.json", ".steps.jsonl", ".messages.jsonl"]) assert.equal(statSync(join(dir, "local-abcd1234" + f)).mode & 0o777, 0o600, f);
    assert.equal(statSync(dir).mode & 0o777, 0o700); assert.match(readFileSync(join(dir, "local-abcd1234.messages.jsonl"), "utf8"), /ZEBRA/);
    assert.ok(!one.asked.some((a) => /local-save|\/goal/.test(a)), JSON.stringify(one.asked));
    assert.equal(one.retention.store, true); assert.deepEqual([one.retention.kept, one.after], [[], ["local-abcd1234"]], "the server saying it was deleted never deletes what is kept here");
    const two = start({ DESK_APP_SERVER: "api-off" });
    assert.match(two.text, /Count the ZEBRA files[\s\S]*There are three/); assert.equal(two.box, true); assert.deepEqual(two.after, ["local-abcd1234"]);
  } finally { rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});
