// THE BROWSER PANE ON A REAL PAGE (bug hunt, 2026-12-26), in a real Electron: a select's option found whatever its spaces and
// capitals; the text of a page with several articles whole.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), here = fileURLToPath(new URL(".", import.meta.url));
const electron = (() => { try { const p = require(require.resolve("electron", { paths: [join(here, "..")] })); return typeof p === "string" && existsSync(p) ? p : ""; } catch { return ""; } })();
const bare = process.platform === "linux" && !process.env.DISPLAY;
const runnable = electron && process.platform !== "win32" && (!bare || spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0);

test("H8-11 options by their words, and every article's text", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), "h8-ud-"));
  const args = ["--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "hunt-8-electron.js")];
  const r = bare ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 80000 }) : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  rmSync(ud, { recursive: true, force: true });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice(12));
  assert.equal(o.error, undefined, o.error);
  assert.equal(o.spaces, "b", "two spaces and capitals: " + o.said);
  assert.equal(o.exact, "a");
  assert.match(o.posts, /First post[\s\S]*Second post/);
  assert.match(o.main, /Only main/); assert.doesNotMatch(o.main, /Side/);
  assert.match(o.one, /The story/); assert.doesNotMatch(o.one, /Menu/);
});
