// Bug hunt, area 10: a cloud chat's git (container/server.mjs), with real git and a "GitHub" of bare repositories in temporary folders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareRepo, pushRepo, gitIn, commitFiles, untrackedNow, ignoreNew, localChanges } from "../container/server.mjs";

const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.c", ...a], { cwd }).toString();
async function chat(files = { "README.md": "# shop\n" }) {
  const top = await mkdtemp(join(tmpdir(), "hunt10-")), seed = join(top, "seed"), hub = join(top, "hub");
  await mkdir(seed); await mkdir(join(hub, "ana"), { recursive: true });
  git(seed, "init", "-q", "-b", "main");
  for (const [f, t] of Object.entries(files)) { await mkdir(join(seed, f, ".."), { recursive: true }); await writeFile(join(seed, f), t); }
  git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  execFileSync("git", ["clone", "-q", "--bare", seed, join(hub, "ana", "shop.git")]);
  const root = join(top, "w"), gitRoot = join(top, "g"), id = "shop-h10", dir = join(root, id), remote = hub + "/";
  await mkdir(root);
  const at = { dir, repo: "ana/shop", branch: "coder/" + id, token: "", remote, gitRoot, root, netWaits: [] };
  const p = await prepareRepo({ ...at, base: "main" });
  assert.equal(p.ok, true, p.why);
  return { top, hub: join(hub, "ana", "shop.git"), seed, dir, at, o: { gitDir: join(gitRoot, id), remote, root }, end: () => rm(top, { recursive: true, force: true }) };
}
const many = (n) => Array.from({ length: n }, (_, i) => "src/components/part-" + String(i).padStart(3, "0") + "/index.txt");
const KEY = "ghp_" + "R7kQ2mZx9VbT4nLw8HsY3cJd6FgP1aEu5oWi";

test("cloud: a secret in the last of many changed files stops the save, as in the first", async () => {
  const c = await chat();
  try {
    for (const f of many(150)) { await mkdir(join(c.dir, f, ".."), { recursive: true }); await writeFile(join(c.dir, f), "x\n"); }
    await writeFile(join(c.dir, "zz-last.js"), "const t = \"" + KEY + "\";\n");
    const p = await pushRepo({ ...c.at, message: "Many files" });
    assert.equal(p.ok, false); assert.deepEqual(p.secretFiles, ["zz-last.js"]);
    assert.equal(git(c.hub, "branch").includes("coder/"), false, "nothing was pushed");
  } finally { await c.end(); }
});

test("cloud: every file of a big commit is named, whole", async () => {
  const c = await chat();
  try {
    const all = [...many(150), "café.txt"];
    for (const f of all) { await mkdir(join(c.dir, f, ".."), { recursive: true }); await writeFile(join(c.dir, f), "x\n"); }
    const p = await pushRepo({ ...c.at, message: "Many files" });
    assert.equal(p.ok, true, p.why); assert.deepEqual([...p.files].sort(), all.sort());
    assert.deepEqual(await commitFiles(c.dir, c.o), { files: p.files });
  } finally { await c.end(); }
});

test("cloud: what the setup made is left out of the chat's work: all of it, whatever its names", async () => {
  const c = await chat();
  try {
    const made = [...Array.from({ length: 200 }, (_, i) => "made-by-the-setup-number-" + i + ".txt"), "réglages.txt", "[id].txt"];
    for (const f of made) await writeFile(join(c.dir, f), "x\n");
    assert.equal((await untrackedNow(c.dir, c.at.gitRoot, c.at.remote, c.at.root)).length, made.length);
    await ignoreNew(c.dir, c.at.gitRoot, c.at.remote, c.at.root);
    assert.deepEqual(await untrackedNow(c.dir, c.at.gitRoot, c.at.remote, c.at.root), []);
    const p = await pushRepo({ ...c.at, message: "x" });
    assert.equal(p.changed, false, JSON.stringify(p.files));
  } finally { await c.end(); }
});

test("cloud: See changes names a file with a space or a quote in its name as it is", async () => {
  const c = await chat();
  try {
    await writeFile(join(c.dir, "my notes.txt"), "x\n"); await writeFile(join(c.dir, 'say "hi".txt'), "x\n");
    await pushRepo({ ...c.at, message: "x", commitOnly: true });
    const r = await localChanges({ dir: c.dir, repo: "ana/shop", against: "main", ...c.o, gitRoot: c.at.gitRoot });
    assert.deepEqual(r.files.map((f) => f.path).sort(), ["my notes.txt", 'say "hi".txt'].sort());
  } finally { await c.end(); }
});
