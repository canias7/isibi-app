// A FILE A RULE KEEPS FROM CODER STAYS OUT OF A SKILL'S TEXT TOO (2026-12-31).
//   SF1  A skill that names files with @: the ones a Read rule on Deny covers aren't put in (by their own name, through a link or from the
//        skill's own folder); the others are, as before. A real local chat, with a fake AI that keeps what it was sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeLocalRunner } from "../container/coder-local.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

test("SF1 a skill's @ files follow the Read rules on Deny", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sf1-"))), home = join(top, "home"), dir = join(top, "shop"), skill = join(dir, ".coder/skills/look");
  mkdirSync(home); mkdirSync(skill, { recursive: true });
  writeFileSync(join(dir, ".env"), "NAME=kept-out-one\n"); writeFileSync(join(dir, "open.md"), "for everyone\n"); writeFileSync(join(skill, "own.md"), "kept-out-two\n");
  symlinkSync(join(dir, ".env"), join(dir, "other.txt"));
  writeFileSync(join(skill, "SKILL.md"), "---\nname: look\ndescription: Look.\n---\nSee @../../../.env\nand @" + join(dir, "other.txt") + "\nand @own.md\nand @../../../open.md\n");
  let heard = "";
  const send = async (q) => { heard += JSON.stringify(q.messages || []); return { message: { role: "assistant", content: "Done." }, usage: { in: 1, out: 1 } }; };
  const r = await makeLocalRunner({ folder: dir, home, login: {}, send, platform: "linux", env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana" } });
  const ask = async (project, deny) => {
    heard = "";
    await r.call("POST", "/turn", { project, text: "/look", messages: [], mode: "default", rules: { allow: [], deny, toolsPage: startingChoices() } });
    for (let k = 0; k < 600; k++) { const st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; if (st && st.result) return heard; await new Promise((ok) => setTimeout(ok, 20)); }
    throw new Error("the turn did not end");
  };
  try {
    const shut = await ask("local-sf0000000001", ["Read(./.env)", "Read(own.md)"]);
    assert.match(shut, /for everyone/);
    assert.doesNotMatch(shut, /kept-out-/);
    const open = await ask("local-sf0000000002", []);
    assert.match(open, /for everyone/); assert.match(open, /kept-out-one/); assert.match(open, /kept-out-two/);
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
});
