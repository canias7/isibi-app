// PERSONAL SKILLS ON THE SKILLS PAGE (live check, 2026-12-06): a skill from the person's own ~/.claude/skills was tagged with
// the chat folder's name ("shop4") and its detail said "In shop4's .claude folder" and "Its text shows here once a chat in this
// folder has started" with no path or text. Causes: the runner did not mark ~/.claude skills (so skillEventList called them
// the folder's, with an absolute path), and the page guessed "folder" for any skill whose source a chat's saved list did not
// give (a chat saved before the list said where each skill comes from). Now: the runner marks them "personal" with their
// path from ~; the page never guesses "folder"; a local chat's running runner is asked for its list again when the page opens.
// SKILLS_FIX_SHOTS=<dir> also writes the owner's screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, statSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { skillEventList } from "../container/coder-skills.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const HOOK = "# Startup hooks\n\nWrite .coder/hooks/start.sh and register it in settings.json.";

function homeWithSkills() {
  const home = mkdtempSync(join(tmpdir(), "skp1206-home-"));
  const sk = join(home, ".coder", "skills", "session-start-hook");
  mkdirSync(sk, { recursive: true });
  writeFileSync(join(sk, "SKILL.md"), "---\nname: startup-hook-skill\ndescription: Creating and developing startup hooks\n---\n" + HOOK + "\n");
  const folder = join(home, "shop4");
  mkdirSync(join(folder, ".coder", "skills", "deploy"), { recursive: true });
  writeFileSync(join(folder, ".coder", "skills", "deploy", "SKILL.md"), "---\ndescription: How we deploy the shop\n---\nRun npm run build.\n");
  return { home, folder };
}

test("skillEventList: a personal skill is 'personal' with its file from ~ and its text; an unmarked one is still the folder's", () => {
  const l = skillEventList([
    { name: "startup-hook-skill", description: "d", user: true, source: "personal", dir: "/home/ana/.coder/skills/session-start-hook", body: HOOK },
    { name: "deploy", description: "d", user: true, dir: "/home/ana/shop4/.coder/skills/deploy", body: "Run it." },
  ], "/home/ana/shop4", undefined, { home: "/home/ana" });
  assert.deepEqual([l[0].source, l[0].file, l[0].text], ["personal", "~/.coder/skills/session-start-hook/SKILL.md", HOOK]);
  assert.deepEqual([l[1].source, l[1].file], ["folder", ".coder/skills/deploy/SKILL.md"]);
});

test("the runner: its turn's skills step and /state?skills=1 mark ~/.coder skills personal, with ~ paths and text; no model call for the list", async () => {
  const { home, folder } = homeWithSkills();
  const roots = [0, 1, 2].map(() => mkdtempSync(join(tmpdir(), "skp1206-r-")));
  let calls = 0;
  const r = await RUN.makeLocalRunner({ folder, home, send: async () => { calls++; return say("Hello."); }, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], env: { ...process.env, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  try {
    for (const p of ["/state?skills=1&project=local-sk1"]) {
      const a = await r.call("GET", p);
      assert.equal(a.status, 200);
      const by = Object.fromEntries(a.body.skills.map((s) => [s.name, s]));
      assert.equal(by["startup-hook-skill"].source, "personal");
      assert.equal(by["startup-hook-skill"].file, "~/.coder/skills/session-start-hook/SKILL.md");
      assert.match(by["startup-hook-skill"].text, /register it in settings\.json/);
      assert.equal(by.deploy.source, "folder");
      assert.equal(by.deploy.file, ".coder/skills/deploy/SKILL.md");
    }
    assert.equal(calls, 0, "listing the skills makes no model call");
    // The turn's own skills step says the same.
    const t = await r.call("POST", "/turn", { project: "local-sk1", messages: [], mode: "default", rules: { allow: [] }, text: "hi" });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const evs = [];
    for (let i = 0; i < 600 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-sk1&since=" + evs.length)).body; evs.push(...(st.events || [])); if (!st.result) await new Promise((ok) => setImmediate(ok)); }
    const ev = evs.find((e) => e.type === "skills");
    assert.ok(ev, "a skills step");
    const hk = ev.list.find((s) => s.name === "startup-hook-skill");
    assert.deepEqual([hk.source, hk.file], ["personal", "~/.coder/skills/session-start-hook/SKILL.md"]);
  } finally { await r.close(); for (const x of [...roots, home]) rmSync(x, { recursive: true, force: true }); }
});

test("no vendor name is written by the Skills page's code (the .coder/skills path aside)", () => {
  const src = readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  const part = src.slice(src.indexOf("THE PLUGINS PAGE: its Skills"), src.indexOf("window.CoderPluginsUI = {"));
  assert.doesNotMatch(part, /(?<!\.)claude|anthropic/i);
});
