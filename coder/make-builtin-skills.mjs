// THE TEXTS OF THE SKILLS BUILT INTO CODER, for the Skills page, which shows them (run `node make-builtin-skills.mjs` from coder/ after changing one:
// container/coder-workflow-skills.mjs, coder-run-skills.mjs or coder-more-skills.mjs). The Worker can't load those modules: they read files.
// `--check` says whether src/coder-builtin-skills.json is as it should be (test/coder-skills-1227.test.mjs asks too).
import { readFileSync, writeFileSync } from "node:fs";
import { WORKFLOW_SKILLS } from "./container/coder-workflow-skills.mjs";
import { RUN_SKILLS } from "./container/coder-run-skills.mjs";
import { MORE_SKILLS } from "./container/coder-more-skills.mjs";

const file = new URL("./src/coder-builtin-skills.json", import.meta.url);
export const builtinSkillsText = () => JSON.stringify([...WORKFLOW_SKILLS, ...RUN_SKILLS, ...MORE_SKILLS].map((s) => ({ name: s.name, text: s.body.trim() })), null, 1) + "\n";
if (process.argv[1] && import.meta.url.endsWith("/" + process.argv[1].split("/").pop())) {
  const now = builtinSkillsText(); let was = ""; try { was = readFileSync(file, "utf8"); } catch { /* none yet */ }
  if (process.argv.includes("--check")) { if (was !== now) { console.error("src/coder-builtin-skills.json is not as the skills are now: run node make-builtin-skills.mjs"); process.exit(1); } }
  else { writeFileSync(file, now); console.log("src/coder-builtin-skills.json: " + JSON.parse(now).length + " skills"); }
}
