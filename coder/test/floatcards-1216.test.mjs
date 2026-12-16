// EVERY CARD IN THE CHAT FLOATS (owner, 2026-12-16: "ALSO NO WHITE CARDS IN SCREEN FOR EVERYTHING, FLOATING, LIKE WHAT WE
// JUST DID, NOT ONLY FOR CONNECTORS PLS"). As Suggested connectors before it (sgfloat-1216): the question card, the plan and
// permission asks above the message box, the files a turn changed, a finished helper's and finished steps' lists, the
// file and page cards, review findings, feedback drafts, the key card and the protected-file asks, a connector's question,
// suggested plugins and skills, schedules, a workflow run, monitor events, notes, errors and goal verdicts: no white or
// tinted box, no border, no shadow, no rounded box and no lines between their rows. Their content starts where Coder's
// words do. Kept on purpose: buttons, fields, chips and icon tiles, code, output and diffs, the workflow's phases diagram,
// the message box, your own message, and menus, dialogs and windows over the page.
//   FC1-FC3  the style sheets (light, plugins, the dark copy)
//   FC4      the page in a real browser: no box left in the chat for each kind of card. FLOAT_SHOTS=<dir> saves 1400x900
//            screenshots (docs/screens/float-1216-*-after.png were made so).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { chatPage, play, boxesInChat } from "./floatcards-1216-page.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const CSS = readFileSync(PUB + "coder.css", "utf8");
const PLUG = readFileSync(PUB + "coder-plugins.css", "utf8");
const DARK = readFileSync(PUB + "coder-dark.css", "utf8");

/** Every rule of `css` whose selector is exactly `sel` (one rule may be written more than once). */
const rules = (css, sel) => {
  const out = [], re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) if (m[1].replace(/\/\*[^]*?\*\//g, "").trim() === sel) out.push(m[2]);
  return out;
};
const BOX = /(^|;)\s*(background(-color)?|border(-top|-right|-bottom|-left)?(-color|-width|-style)?|border-radius|box-shadow)\s*:/;
// Each card's own rules, as written in the light sheets.
const CARDS = [
  [CSS, ".cd-ask"], [CSS, ".cd-ask-q"], [CSS, ".cd-ask-one+.cd-ask-one .cd-ask-q"], [CSS, ".cd-ask-row"],
  [CSS, ".cd-perm"], [CSS, ".cd-perm.cd-plan"], [CSS, ".cd-plan-body h4:first-child"], [CSS, ".cd-plan .cd-perm-q"], [CSS, ".cd-plan .cd-perm-done"],
  [CSS, "#gfApp .cd-permin"],
  [CSS, ".cd-secret"], [CSS, ".cd-filecard"], [CSS, ".cd-pagecard"], [CSS, "#gfApp .cd-qscard"],
  [CSS, "#gfApp .cd-sf-files"], [CSS, "#gfApp .cd-sf-fhead"], [CSS, "#gfApp .cd-sf-box"], [CSS, "#gfApp .cd-sf-row"], [CSS, "#gfApp .cd-hd-box"], [CSS, "#gfApp .cd-hd-row"],
  [CSS, "#gfApp .cd-findings, #gfApp .cd-fbcard"], [CSS, ".cd-sched"], [CSS, ".cd-sched-row"], [CSS, "#gfApp .cd-sched"], [CSS, "#gfApp .cd-sched li"],
  [CSS, "#gfApp .cd-wfc"], [CSS, ".cd-monev"], [CSS, ".cd-gh"], [CSS, ".cd-err, .cd-errbar"], [CSS, ".cd-localnote.cd-savecard"], [CSS, ".cd-localnote.cd-savecard.cd-note-warn"],
  [CSS, "#gfApp .cd-goalline"], [CSS, "#gfApp .cd-goalline.is-met"], [CSS, "#gfApp .cd-watchroom"],
  [PLUG, "#gfApp .cpx-card"], [PLUG, "#gfApp .cpx-foot"], [PLUG, "#gfApp .cpx-cardwarn"],
];

test("FC1 each card in the chat: no background, border, rounded box or shadow on its own rules", () => {
  for (const [css, sel] of CARDS) {
    const found = rules(css, sel);
    assert.ok(found.length, "rule not found: " + sel);
    for (const body of found) assert.doesNotMatch(body, BOX, sel + " {" + body + "}");
  }
  // (Gone: the live card's yellow ring, the plan's shadows, the lines between a card's rows, the picked row's tint.)
  assert.doesNotMatch(CSS, /\.cd-perm\.is-live \{/);
  assert.doesNotMatch(CSS, /\.cd-perm\.cd-plan\.is-live \{/);
  assert.doesNotMatch(CSS, /\.cd-ask\.is-live \.cd-ask-row:has\(> input:checked\)\{background/);
  assert.doesNotMatch(CSS, /#gfApp \.cd-(hd|sf)-row \+ \.cd-(hd|sf)-row \{ border-top/);
  assert.doesNotMatch(PLUG, /#gfApp \.cpx-prop \{ border-top/);
});

test("FC2 the waiting ask above the message box: no box, its lines from the box's left edge; the controls keep theirs", () => {
  const [in1] = rules(CSS, "#gfApp .cd-permin > .cd-perm");
  assert.match(in1, /border: 0 !important; border-radius: 0 !important; padding: 2px 0 !important; box-shadow: none !important;/);
  assert.doesNotMatch(in1, /background/);
  assert.doesNotMatch(CSS, /#gfApp \.cd-permin > \.cd-perm \{ background: #30302e/);
  // (Buttons stay buttons, fields stay fields, code stays in its box.)
  assert.match(CSS, /\.cd-ask-skip\{border:1px solid #dcd9d4;background:#fff/);
  assert.match(CSS, /\.cd-perm-pre \{ background: #faf9f6; border: 1px solid #ece9e2;/);
  assert.match(CSS, /#gfApp \.cd-wfc-cv \{ margin-top: 10px; border: 1px solid #e5e3de;/);
  assert.match(CSS, /\.cd-secret-in\{[^}]*border:1px solid #d9d6cf/);
  // (Lined up with Coder's words: no side padding inside the floating plugin and skill suggestions.)
  assert.match(PLUG, /#gfApp \.cpx-card \.cpx-head, #gfApp \.cpx-card \.cpx-why, #gfApp \.cpx-card \.cpx-row, #gfApp \.cpx-card \.cpx-note \{ padding-left: 0; padding-right: 0; \}/);
});

test("FC3 the dark sheet has no box for them either", () => {
  const sels = [".cd-ask", ".cd-ask-q", ".cd-ask-row", ".cd-perm", ".cd-perm.is-live", ".cd-perm.cd-plan", ".cd-perm.cd-plan.is-live", "#gfApp .cd-permin > .cd-perm",
    ".cd-secret", ".cd-filecard", ".cd-pagecard", "#gfApp .cd-qscard", "#gfApp .cd-sf-files", "#gfApp .cd-sf-fhead", "#gfApp .cd-sf-box", "#gfApp .cd-hd-box",
    "#gfApp .cd-findings, #gfApp .cd-fbcard", ".cd-sched", ".cd-sched-row", "#gfApp .cd-sched", "#gfApp .cd-wfc", ".cd-monev", ".cd-gh", ".cd-err, .cd-errbar",
    ".cd-localnote.cd-savecard", ".cd-localnote.cd-savecard.cd-note-warn", "#gfApp .cd-goalline", "#gfApp .cd-goalline.is-met", "#gfApp .cd-watchroom", "#gfApp .cpx-card", "#gfApp .cpx-cardwarn"];
  for (const sel of sels) for (const body of rules(DARK, sel)) assert.doesNotMatch(body, BOX, "dark " + sel + " {" + body + "}");
  assert.doesNotMatch(DARK, /\.cd-plan-body h4:first-child \{[^}]*border/);
  assert.doesNotMatch(DARK, /\.cd-plan \.cd-perm-q \{[^}]*border/);
  assert.doesNotMatch(DARK, /#gfApp \.cpx-foot, #gfApp \.cpx-prop \{ border-color/);
});

// THE PAGE: each kind of card played into the chat (the desktop app's runner faked, no AI call), then every element in the
// chat and in the ask above the box is checked for a box of its own. What may keep one: chips, icon tiles, the waiting
// line's highlighter, output, and the workflow's phases diagram.
const KEEP = /^(cd-ask-h|cd-ask-need|cd-filecard-icon|B|cd-pagecard-ic|cpx-ic|cd-secret-icon|cd-perm-ic|cd-sev|cd-cat|cd-hd-out|cd-wfc-[a-z]+( is-[a-z]+)?)$/;
const SHOTS = process.env.FLOAT_SHOTS || "";
const PLAYS = [
  ["ask", ".cd-ask.is-live"], ["plan", ".cd-permin .cd-plan"], ["perm", ".cd-permin .cd-pl.is-live"], ["files", ".cd-sf-files"], ["helper", ".cd-hl"],
  ["helperdone", ".cd-hd-sum"], ["workflow", ".cd-wfc"], ["bg", ".cd-group"], ["cards", ".cpx-card"], ["asks", ".cd-elicit"], ["notes", ".cd-goalline"],
];
for (const dark of [false, true]) {
  test("FC4 the page" + (dark ? ", dark" : "") + ": no box left in the chat for any kind of card", skip, async () => {
    const browser = await chromium.launch();
    try {
      for (const [name, sel] of PLAYS) {
        const { ctx, p, errors } = await chatPage(browser, { dark });
        await play(p, name, sel);
        if (name === "helperdone") { await p.click(".cd-hd-sum"); await p.locator(".cd-hd-rh").first().click(); await p.waitForSelector(".cd-hd-box .cd-hd-out"); }
        const left = (await boxesInChat(p)).filter((b) => !KEEP.test(b.cls));
        assert.deepEqual(left, [], name);
        assert.deepEqual(errors, [], name);
        if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, "float-1216-" + name + (dark ? "-dark" : "") + "-after.png") }); }
        await ctx.close();
      }
    } finally { await browser.close(); }
  });
}
