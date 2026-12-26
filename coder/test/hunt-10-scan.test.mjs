// Bug hunt, area 10: the look for keys before a commit reads the repository's new files wherever the chat stands in it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanCommand, UNTRACKED_MAX } from "../container/coder-commitscan.mjs";

const KEY = "ghp_" + "R7kQ2mZx9VbT4nLw8HsY3cJd6FgP1aEu5oWi";
test("a key in a new file is found from the top and from a folder inside, as git add -A takes it; the last of the most new files too", { skip: process.platform === "win32" ? "a POSIX shell" : false }, async () => {
  const d = await mkdtemp(join(tmpdir(), "hunt10s-")), git = (...a) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", ...a], { cwd: d });
  try {
    git("init", "-q"); git("commit", "-qm", "0", "--allow-empty"); await mkdir(join(d, "sub"));
    await writeFile(join(d, "sub", "ok.js"), "let a = 1\n"); await writeFile(join(d, "z key.js"), "const t = \"" + KEY + "\";\n");
    const hits = async (cwd) => (await scanCommand("git add -A && git commit -m x", async (sh) => execFileSync("sh", ["-c", sh], { cwd, maxBuffer: 1 << 26 }).toString())).hits;
    for (const cwd of [d, join(d, "sub")]) { const h = await hits(cwd); assert.equal(h.length, 1, cwd); assert.match(h[0].file, /z key\.js$/); }
    for (let i = 0; i < UNTRACKED_MAX - 2; i++) await writeFile(join(d, "sub", "f" + i), "x\n"); assert.equal((await hits(d)).length, 1);
  } finally { await rm(d, { recursive: true, force: true }); }
});
