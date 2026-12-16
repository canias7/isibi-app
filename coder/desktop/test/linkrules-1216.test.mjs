// LINKED RULES ON THE MEMORY PAGE (2026-12-16; memory.js instructions). Local chats follow links in ~/.coder/rules and a
// folder's .coder/rules (container/coder-local.mjs userInstructions, the rule loader), as Claude Code's rules folders "support
// symlinks". The page now lists them the same way (linked files and folders, a loop passed by, .md only, no hidden names,
// 200 files, 10 deep) and says which are links (`links`), so it shows them view only. Writing and deleting still never go
// through a link (Claude Code's Edit and Write "refuse to write through a symlink").
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

const require = createRequire(import.meta.url);
const { makeMemory } = require("../memory.js");
const put = (f, t) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t); };

test("DL1 personal rules through a linked folder and a linked file are listed and marked; a loop is passed by; hidden and non-.md left out", () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "coder-dl1-")));
  try {
    const home = join(d, "home"), shared = join(d, "shared"), R = join(home, ".coder", "rules");
    put(join(R, "plain.md"), "Plain.");
    put(join(shared, "team.md"), "Team.");
    put(join(shared, ".secret.md"), "Hidden.");
    put(join(shared, "x.txt"), "No.");
    symlinkSync(shared, join(R, "shared"));
    symlinkSync(join(shared, "team.md"), join(R, "one.md"));
    symlinkSync(R, join(R, "loop"));
    const x = makeMemory({ home, isTrusted: () => false }).instructions("");
    assert.deepEqual(x.rules, { "one.md": "Team.", "plain.md": "Plain.", "shared/team.md": "Team." });
    assert.deepEqual(x.links.rules, { "one.md": { to: join(shared, "team.md") }, "shared/team.md": { to: join(shared, "team.md") } });
    assert.equal(x.links.personal, undefined);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("DL2 a linked ~/.coder/CODER.md is read and marked; a folder's rule linked out of it is marked out", () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "coder-dl2-")));
  try {
    const home = join(d, "home"), shop = join(d, "shop"), far = join(d, "far");
    put(join(far, "me.md"), "Answer plainly.");
    mkdirSync(join(home, ".coder"), { recursive: true });
    symlinkSync(join(far, "me.md"), join(home, ".coder", "CODER.md"));
    put(join(far, "rule.md"), "Far rule.");
    put(join(shop, "docs", "in.md"), "In rule.");
    mkdirSync(join(shop, ".coder", "rules"), { recursive: true });
    symlinkSync(join(far, "rule.md"), join(shop, ".coder", "rules", "far.md"));
    symlinkSync(join(shop, "docs"), join(shop, ".coder", "rules", "docs"));
    const x = makeMemory({ home, isTrusted: (f) => f === shop }).instructions(shop);
    assert.equal(x.personal, "Answer plainly.");
    assert.deepEqual(x.links.personal, { to: join(far, "me.md") });
    assert.deepEqual(x.projectRules, { "docs/in.md": "In rule.", "far.md": "Far rule." });
    assert.deepEqual(x.links.projectRules, { "docs/in.md": { to: join(shop, "docs", "in.md") }, "far.md": { to: join(far, "rule.md"), out: true } });
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("DL3 writing and deleting still refuse a link: the file's own or a folder's on the way; the target is untouched", () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "coder-dl3-")));
  try {
    const home = join(d, "home"), shared = join(d, "shared"), R = join(home, ".coder", "rules");
    put(join(shared, "team.md"), "Team.");
    mkdirSync(R, { recursive: true });
    symlinkSync(shared, join(R, "shared"));
    symlinkSync(join(shared, "team.md"), join(R, "one.md"));
    const m = makeMemory({ home, isTrusted: () => false });
    assert.match(m.write({ where: "rule", name: "one.md", text: "x", base: "Team." }).why, /link/);
    assert.match(m.write({ where: "rule", name: "shared/team.md", text: "x", base: "Team." }).why, /link/);
    assert.match(m.remove({ where: "rule", name: "one.md" }).why, /link/);
    assert.match(m.remove({ where: "rule", name: "shared/team.md" }).why, /link/);
    assert.equal(readFileSync(join(shared, "team.md"), "utf8"), "Team.");
  } finally { rmSync(d, { recursive: true, force: true }); }
});
