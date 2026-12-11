// THE NEW-CHAT PICKER AND THE PLAN / AUTO DROPDOWN (owner, 2026-12-11). Source checks on public/coder.js and coder.css.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

test("NCP1 picker: a GitHub repository tab and a small folder box that opens the folder picker", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /cd-nl-ptab is-cur[^']*'\s*\+\s*ICON\.gh\s*\+\s*'<span>GitHub repository/);
  assert.match(h, /id="cdNlOpenFolder"[^>]*aria-label="Open a folder on this computer"/);
  assert.match(h, /cd-nl-pplus/);
  assert.doesNotMatch(h, /Select folder to work in/);
  assert.match(JS, /on\('#cdNlOpenFolder', 'click', \(\) => \{.*chooseFolder\(\)/);
});

test("NCP2 picker: one card with Search repositories and thin rows; not connected stays greyed", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /cd-nl-pcard/);
  assert.match(h, /placeholder="Search repositories"/);
  assert.match(h, /data-clone=/);
  assert.match(h, /Connect GitHub to pick a repository/);
  assert.match(CSS, /\.cd-nl-prow \{[^}]*height: 36px/);
  assert.match(CSS, /\.cd-nl-pcard \{[^}]*width: 520px[^}]*border: 1px solid[^}]*border-radius: 14px/);
  assert.match(CSS, /\.cd-nl-pfold \{[^}]*width: 96px/);
  assert.match(CSS, /\.cd-nl-pfold svg \{[^}]*width: 34px/);
});

test("NCP3 mode: a dropdown with only Plan and Auto, no Manual", () => {
  const h = fn("localSwitchHTML");
  assert.match(h, /aria-haspopup="menu"/);
  assert.match(JS, /\['plan', 'Plan', 'Looks and plans first, changes nothing until you say go'\]/);
  assert.match(JS, /\['default', 'Auto', 'Works on its own, following your Tools page'\]/);
  assert.match(JS, /const LOCAL_SWITCH = \[\['default', 'Auto'\], \['plan', 'Plan'\]\];/);
  assert.match(CSS, /\.cd-mdd \{[^}]*bottom: calc\(100% \+ 6px\)/);
  assert.doesNotMatch(JS, /LOCAL_PLAN_TIP = 'Manual/);
});

test("NCP4 Auto is sent as the Tools-page mode; old Manual / Auto chats open as Auto; the key toggles Plan and Auto", () => {
  assert.match(fn("localChatMode"), /if \(m === 'auto'\) m = 'default';/);
  assert.match(fn("nextLocalMode"), /cur === 'plan' \? 'default' : 'plan'/);
  assert.match(JS, /await setChatMode\(plan \? 'plan' : 'default'\);/);
  assert.match(JS, /localSwitchHTML\('cdNlPlan', plan \? 'plan' : 'default', 'Manual', LOCAL_PLAN_TIP\)/);
});

test("NCP5 one model and effort button opens a Model / Effort menu; no old selects", () => {
  const h = fn("modelEffortHTML");
  assert.match(h, /id="cdModelEff"/);
  assert.match(h, /esc\(m\.name\) \+ ' · ' \+ esc\(EFFORT_NAME\[eff\]/);
  assert.match(h, /cd-mdd-h">Model/);
  assert.match(h, /cd-mdd-sep/);
  assert.match(h, /cd-mdd-h">Effort/);
  assert.match(h, /filter\(\(e\) => e !== 'max'\)/);
  assert.match(JS, /EFFORT_HINT = \{ low: 'fastest', medium: 'balanced', high: 'thinks longer', xhigh: 'thinks longest' \}/);
  assert.doesNotMatch(JS, /<select id="cdModel"|<select id="cdEffort"/);
  assert.match(JS, /on\('\[data-me-effort\]', 'click'[^\n]*S\.pick = \{ \.\.\.S\.pick, effort:[^\n]*savePick\(\)/);
  assert.match(JS, /modelEffortHTML\(m\) \+\s*\n\s*localSwitchHTML\('cdNlPlan'/);
  assert.match(CSS, /\.cd-mdd-me \{ width: 220px; \}/);
  assert.match(JS, /e\.key === 'Escape' && \(S\.ctxOpen \|\| S\.mddOpen\)/);
});
