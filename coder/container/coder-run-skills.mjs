// /run, /verify AND /run-skill-generator, CLAUDE CODE'S BUNDLED SKILLS (2026-12-03; Claude Code's skills docs, "Run and verify
// your app": "/run Launch and drive your app to see a change working", "/verify Build and run your app to confirm a code
// change does what it should, without falling back to tests or type checks", "/run-skill-generator Teach /run and /verify how
// to build and launch your project"). As far as Coder's cloud machine goes: a CLI, a server or a browser-driven app runs and
// is looked at there (a page through the browser tools when the chat has them, else curl); a desktop window (Electron, a
// native GUI) or a phone app has no screen on the machine, so the skills say so and check what can run without one. On the
// person's own computer it opens in front of them. (2026-12-31.)
import { skillFrom } from "./coder-skills.mjs";

const LAUNCH = `How to launch it, in this order:
1. A recorded recipe: a project skill named run-<name> (in .coder/skills/run-*/SKILL.md) or a recorded verify skill. If one fits this app, follow it exactly.
2. Otherwise infer it from the project type and from the README, package.json scripts, Makefile, Procfile, docker-compose file or similar:
   - CLI: build it, then run it with arguments that exercise the change, and read its output.
   - Server or API: start it in the background (bash with run_in_background), wait until its port answers, then call the endpoints the change touches with curl.
   - Browser-driven app (a web page): start its dev server in the background; if you have the browser tools (navigate, computer, read_page), open http://localhost:<port>, drive the page to the changed part and take a screenshot to show the owner; else fetch the page with curl.
   - TUI: run it in tmux (new-session -d, send-keys, capture-pane) and read the screen.
   - Desktop window (Electron, a native GUI) or a phone app: on Coder's cloud machine there is no screen for one: say so, and run what can run without one (its build, its web part or its main process's own output). On the owner's own computer it opens on their screen, where you can't see it: start it in the background, read its output, and tell them what to look at.
   - Library: write a short script that calls the changed code the way a user of the library would, and run it.
3. A database, an env file or a multi-step build the inference misses: work it out from the project's files, never with made-up secrets; name what is missing if it can't run.
Stop what you started in the background when you are done.`;

const RUN = `---
name: run
description: Launch and drive this project's app to see a change working. Use when asked to run, start, or screenshot the app, or to confirm a change works in the real app (not just tests).
---
Launch the project's app on this machine and drive it until you can see the change (or what the owner asked about) working.

${LAUNCH}

Report what you ran, what you saw (the output, the response, or the screenshot), and anything that kept it from running.`;

const VERIFY = `---
name: verify
description: Build and run the app to confirm a code change does what it should, without falling back to tests or type checks.
---
Confirm that the current change does what it should by building and running the app itself. Tests and type checks are not a substitute: if the app can't be run, say so instead of reporting them as verification.

1. Read the change (git diff, and the task it was for) and decide what, in the running app, would show it works.
2. Build and launch the app.
${LAUNCH}
3. Exercise the changed behaviour, including the edge the change is about, and compare what happens with what should happen.
4. Answer: verified, or not, with the evidence (output, response, screenshot), and what failed.

Recording the recipe: when there was no recorded recipe and you got the app built and driven, write what worked (install commands, env vars without their secret values, the launch and check steps) to .coder/skills/verify/SKILL.md at the repository root, or in the touched package's folder in a monorepo, with front matter name: verify and a one-line description, so later runs follow the same steps. Edit a recorded file only when it steered a run wrong (a command that failed or a missing step).`;

const GENERATOR = `---
name: run-skill-generator
description: Teach /run and /verify how to build and launch this project, by recording a working recipe as a project skill.
---
Record how to build and launch this project, so /run, /verify and every other agent in the repository follow the recipe instead of rediscovering it.

1. Start from a clean environment: a fresh install of the dependencies the way the repository does it (npm ci, pnpm install, pip install -r …, make …).
2. Get the app running: work out the install commands, the env vars (names only, never secret values), any database or service it needs, the build and the launch command, and how to see it working (the port and a URL to open, a command and its expected output).
${LAUNCH}
3. Once it runs, write the recipe to .coder/skills/run-<name>/SKILL.md (<name>: the app's short name), with front matter name: run-<name> and a description saying it launches this app; its body lists the exact steps that worked, in order, and how to check the app is up. Put a launch script beside it if the steps are long.
4. Commit it. Run this skill again when the build or launch process changes.`;

export const RUN_SKILL_TEXTS = Object.freeze({ run: RUN, verify: VERIFY, "run-skill-generator": GENERATOR });
export const RUN_SKILLS = Object.freeze(Object.keys(RUN_SKILL_TEXTS).map((n) => Object.freeze({ ...skillFrom(RUN_SKILL_TEXTS[n], n, null), builtin: true })));
/** The chat's skills with /run, /verify and /run-skill-generator after them (a repository's skill of the same name replaces the bundled one). */
export function withRunSkills(skills) {
  const out = Array.isArray(skills) ? skills.slice() : [];
  const have = new Set(out.map((s) => String(s && s.name).toLowerCase()));
  for (const s of RUN_SKILLS) if (!have.has(s.name)) out.push({ ...s });
  return out;
}
