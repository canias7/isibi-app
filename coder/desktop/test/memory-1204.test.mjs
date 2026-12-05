// A FOLDER'S MEMORIES, READ AND SAVED BY THE APP (2026-12-04; memory.js): the Memory page lists what a local chat remembered
// about a folder, on this computer, with no chat open. Only a folder the person trusted; only plain .md files in its own
// memory folder under ~/.coder/projects/.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeMemory, memoryDir, projectKey, FILE_MAX } = require("../memory.js");
// (As a path, not a web address's: on Windows `.pathname` is "/D:/a/…", which joined to a drive gave "D:\\D:\\a\\…". 2026-12-05.)
const here = fileURLToPath(new URL(".", import.meta.url));
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));

test("MM1 lists a trusted folder's memory files, and nothing else's", () => {
  const d = tmp("mm1"), home = join(d, "home"), shop = join(d, "shop"), blog = join(d, "blog");
  for (const x of [home, shop, blog]) mkdirSync(x);
  const m = makeMemory({ home, isTrusted: (f) => f === shop });
  assert.equal(memoryDir(home, shop), join(home, ".coder", "projects", projectKey(shop), "memory"));
  assert.match(projectKey(shop), /^[A-Za-z0-9-]+$/);
  assert.deepEqual(m.list(shop).files, {}, "no memories yet");
  const dir = memoryDir(home, shop); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "MEMORY.md"), "- [Tests](tests.md)\n"); writeFileSync(join(dir, "tests.md"), "Use npm test.\n");
  writeFileSync(join(dir, "other.txt"), "no"); mkdirSync(join(dir, "sub.md"));
  symlinkSync(join(d, "secret"), join(dir, "link.md"));
  const got = m.list(shop);
  assert.equal(got.ok, true); assert.equal(got.folder, shop);
  assert.deepEqual(got.files, { "MEMORY.md": "- [Tests](tests.md)\n", "tests.md": "Use npm test.\n" });
  assert.equal(m.list(blog).ok, false, "a folder not trusted");
  assert.equal(m.list("").ok, false); assert.equal(m.list("shop").ok, false, "a full path only");
});

test("MM2 saves one .md file in the folder's memory folder; never outside it, never through a link", () => {
  const d = tmp("mm2"), home = join(d, "home"), shop = join(d, "shop");
  for (const x of [home, shop]) mkdirSync(x);
  const m = makeMemory({ home, isTrusted: (f) => f === shop });
  assert.deepEqual(m.save(shop, "tests.md", "Use npm test.\n"), { ok: true });
  assert.equal(readFileSync(join(memoryDir(home, shop), "tests.md"), "utf8"), "Use npm test.\n");
  for (const bad of ["../x.md", "a/b.md", "a\\b.md", "x.txt", ".x.md", "", "x".repeat(200) + ".md"]) assert.equal(m.save(shop, bad, "x").ok, false, bad);
  symlinkSync(join(d, "secret"), join(memoryDir(home, shop), "link.md"));
  assert.equal(m.save(shop, "link.md", "x").ok, false); assert.equal(existsSync(join(d, "secret")), false);
  assert.equal(m.save(shop, "big.md", "x".repeat(FILE_MAX + 1)).ok, false);
  assert.equal(m.save(shop, "n.md", 5).ok, false, "text only");
  assert.equal(m.save(join(d, "blog"), "a.md", "x").ok, false, "a folder not trusted");
});

test("MM3 wired into the app: the page's bridge, the main process (this site's own pages only), and the packed files", () => {
  const main = readFileSync(join(here, "..", "main.js"), "utf8"), preload = readFileSync(join(here, "..", "preload.js"), "utf8");
  assert.match(main, /require\("\.\/memory"\)/);
  assert.match(main, /ipcMain\.handle\("local:memory", allowed\(/);
  assert.match(main, /ipcMain\.handle\("local:memorySave", allowed\(/);
  assert.match(preload, /memory: \(o\) => ipcRenderer\.invoke\("local:memory", /);
  assert.match(preload, /memorySave: \(o\) => ipcRenderer\.invoke\("local:memorySave", /);
  assert.ok(JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8")).build.files.includes("memory.js"));
});
