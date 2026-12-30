// EVERY CARD IN THE CHAT FLOATS (owner, 2026-12-16: "ALSO NO WHITE CARDS IN SCREEN FOR EVERYTHING, FLOATING, LIKE WHAT WE
// JUST DID, NOT ONLY FOR CONNECTORS PLS"). As Suggested connectors before it (sgfloat-1216): the question card, the plan and
// permission asks above the message box, the files a turn changed, a finished helper's and finished steps' lists, the
// file and page cards, review findings, the key card and the protected-file asks, a connector's question,
// suggested plugins and skills, schedules, a workflow run, monitor events, notes, errors and goal verdicts: no white or
// tinted box, no border, no shadow, no rounded box and no lines between their rows. Their content starts where Coder's
// words do. Kept on purpose: buttons, fields, chips and icon tiles, code, output and diffs, the workflow's phases diagram,
// the message box, your own message, and menus, dialogs and windows over the page.
//   FC1-FC3  the style sheets (light, plugins, the dark copy)
//   FC4      the page in a real browser: no box left in the chat for each kind of card. FLOAT_SHOTS=<dir> saves 1400x900
//            screenshots (docs/screens/float-1216-*-after.png were made so; -after2.png after the second pass).
// SECOND PASS (owner, 2026-12-16, on the after screenshots: "for 6, leave it with the card and also for the plan too ... make
// sure that if there's no card the start of it aligns, make sure it's parallel"):
//   FC5      the key card and its family (.cd-secret: change a file, run a command, Gloopy's paused cards) and the plan card
//            (in the chat and waiting above the box, with its lines under the title and above the question) keep their card,
//            light and dark, as before.
//   FC6      the page: every floating item starts at the x where Coder's words start (the ask above the box too), and each
//            row of controls on an item's right ends on the chat's right edge, within 1px, light and dark.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { chatPage, play, boxesInChat, edgesInChat } from "./floatcards-1216-page.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const CSS = readFileSync(PUB + "coder.css", "utf8").replace(/, #gfGloopyApp [^{,]+(?= \{)/g, "");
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
  [CSS, ".cd-perm"],
  [CSS, "#gfApp .cd-permin"],
  [CSS, ".cd-filecard"], [CSS, ".cd-pagecard"], [CSS, ":is(#gfApp, #gfGloopyApp) .cd-qscard"],
  [CSS, "#gfApp .cd-sf-files"], [CSS, "#gfApp .cd-sf-fhead"], [CSS, "#gfApp .cd-hd-box"], [CSS, "#gfApp .cd-hd-row"],
  [CSS, "#gfApp .cd-findings"], [CSS, ".cd-sched"], [CSS, ".cd-sched-row"], [CSS, "#gfApp .cd-sched"], [CSS, "#gfApp .cd-sched li"],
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
  assert.doesNotMatch(CSS, /\.cd-ask\.is-live \.cd-ask-row:has\(> input:checked\)\{background/);
  assert.doesNotMatch(CSS, /#gfApp \.cd-(hd|sf)-row \+ \.cd-(hd|sf)-row \{ border-top/);
  assert.doesNotMatch(PLUG, /#gfApp \.cpx-prop \{ border-top/);
});

test("FC2 the waiting ask above the message box: no box, its lines from where Coder's words start; the controls keep theirs", () => {
  const [in1] = rules(CSS, "#gfApp .cd-permin > .cd-perm");
  assert.match(in1, /border: 0 !important; border-radius: 0 !important; padding: 2px 0 2px 42px !important; box-shadow: none !important;/);
  assert.match(CSS, /#gfApp \.cd-av-on \{ padding-left: 42px; \}/);
  assert.match(CSS, /#gfApp \.cd-permin > \.cd-perm \{ padding-left: 32px !important; \}/);
  assert.match(CSS, /#gfApp \.cd-watchroom \{ margin: 0 0 8px; padding: 4px 0 4px 42px;/);
  // (No narrower width on a floating item, so the controls at its right reach the chat's right edge.)
  for (const sel of [".cd-ask", ".cd-ask.is-many", ".cd-perm", ".cd-filecard"]) for (const body of rules(CSS, sel)) assert.doesNotMatch(body, /max-width:\s*\d/, sel);
  for (const body of rules(PLUG, "#gfApp .cpx-card")) assert.doesNotMatch(body, /max-width:\s*\d/);
  assert.doesNotMatch(in1, /background/);
  assert.doesNotMatch(CSS, /#gfApp \.cd-permin > \.cd-perm \{ background: #303030/);
  // (Buttons stay buttons, fields stay fields, code stays in its box.)
  assert.match(CSS, /\.cd-ask-skip\{border:1px solid #e2e2e2;background:#fff/);
  assert.match(CSS, /\.cd-perm-pre \{ background: #fbfbfb; border: 1px solid #ededed;/);
  assert.match(CSS, /#gfApp \.cd-wfc-cv \{ margin-top: 10px; border: 1px solid #e9e9e9;/);
  assert.match(CSS, /\.cd-secret-in\{[^}]*border:1px solid #d6d6d6/);
  // (Lined up with Coder's words: no side padding inside the floating plugin and skill suggestions.)
  assert.match(PLUG, /#gfApp \.cpx-card \.cpx-head, #gfApp \.cpx-card \.cpx-why, #gfApp \.cpx-card \.cpx-row, #gfApp \.cpx-card \.cpx-note \{ padding-left: 0; padding-right: 0; \}/);
});

test("FC3 the dark sheet has no box for them either", () => {
  const sels = [".cd-ask", ".cd-ask-q", ".cd-ask-row", ".cd-perm", ".cd-perm.is-live", "#gfApp .cd-permin > .cd-perm",
    ".cd-filecard", ".cd-pagecard", ":is(#gfApp, #gfGloopyApp) .cd-qscard", "#gfApp .cd-sf-files", "#gfApp .cd-sf-fhead", ".tl-list", "#gfApp .cd-hd-box",
    "#gfApp .cd-findings", ".cd-sched", ".cd-sched-row", "#gfApp .cd-sched", "#gfApp .cd-wfc", ".cd-monev", ".cd-gh", ".cd-err, .cd-errbar",
    ".cd-localnote.cd-savecard", ".cd-localnote.cd-savecard.cd-note-warn", "#gfApp .cd-goalline", "#gfApp .cd-goalline.is-met", "#gfApp .cd-watchroom", "#gfApp .cpx-card", "#gfApp .cpx-cardwarn"];
  for (const sel of sels) for (const body of rules(DARK, sel)) assert.doesNotMatch(body, BOX, "dark " + sel + " {" + body + "}");
  assert.doesNotMatch(DARK, /#gfApp \.cpx-foot, #gfApp \.cpx-prop \{ border-color/);
});

// THE PAGE: each kind of card played into the chat (the desktop app's runner faked, no AI call), then every element in the
// chat and in the ask above the box is checked for a box of its own. What may keep one: chips, icon tiles, the waiting
// line's highlighter, output (a step's Input and Output), and the workflow's phases diagram; and Coder's own words and its question, gray since 2026-12-30.
const BOXED = ".cd-secret, .cd-plan";
const KEEP = /^(cl-say|gf-askc( (is|cd)-[a-z]+)*|gf-askc-(in|no|yes)( [^|]*)?|cd-ask( is-[a-z]+)*|cd-ask-h|cd-ask-need|cd-filecard-icon|B|cd-pagecard-ic|cpx-ic|cd-secret-icon|cd-perm-ic|cx-badge( cx-logo)?|cd-sev|cd-cat|cd-hd-out|tl-box( is-[a-z]+)*|cd-wfc-[a-z]+( is-[a-z]+)?)$/;
const SHOTS = process.env.FLOAT_SHOTS || "";
const PLAYS = [
  ["ask", ".cd-ask.is-live"], ["plan", ".cd-permin .cd-plan"], ["perm", ".gf-askc.is-live"], ["files", ".cd-sf-files"], ["helper", ".cd-hl"],
  ["helperdone", ".cd-hd-sum"], ["workflow", ".cd-wfc"], ["bg", ".cd-group"], ["cards", ".cpx-card"], ["asks", ".cd-elicit"], ["notes", ".cd-goalline"],
];
for (const dark of [false, true]) {
  test("FC4 the page" + (dark ? ", dark" : "") + ": no box left in the chat for any kind of card", skip, async () => {
    const browser = await chromium.launch();
    try {
      for (const [name, sel] of PLAYS) {
        const { ctx, p, errors } = await chatPage(browser, { dark });
        await play(p, name, sel);
        if (name === "helperdone") { await p.waitForSelector(".cd-hd-box .cd-hd-out"); }
        const left = (await boxesInChat(p, BOXED)).filter((b) => !KEEP.test(b.cls));
        assert.deepEqual(left, [], name);
        // (The cards the owner kept do have their box.)
        for (const el of await p.$$(BOXED.split(", ").map((s) => "#cdLog " + s + ", .cd-permin " + s).join(", "))) {
          const st = await el.evaluate((e) => { const s = getComputedStyle(e); return { bw: parseFloat(s.borderTopWidth), bg: s.backgroundColor, r: parseFloat(s.borderTopLeftRadius) }; });
          assert.ok(st.bw >= 1 && st.r >= 14 && !/rgba\(0, 0, 0, 0\)|transparent/.test(st.bg), name + " kept card " + JSON.stringify(st));
        }
        assert.deepEqual(errors, [], name);
        if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, "float-1216-" + name + (dark ? "-dark" : "") + "-after.png") }); }
        await ctx.close();
      }
    } finally { await browser.close(); }
  });
}

test("FC5 the key card and its family, and the plan card, keep their card (light and dark)", () => {
  assert.deepEqual(rules(CSS, ".cd-secret"), ["border:1px solid #e8e8e8;border-radius:18px;padding:22px 20px 18px;margin:10px 0;background:#fbfbfb;text-align:center"]);
  assert.match(CSS, /\.cd-secret-icon\{width:52px;height:52px;margin:0 auto 12px;/);
  assert.match(rules(CSS, ".cd-perm.cd-plan")[0], /padding: 22px 26px 20px; border: 1px solid #e9e9e9; border-radius: 16px; background: #fff; box-shadow: 0 1px 2px rgba\(0,0,0,\.04\), 0 8px 24px rgba\(30, 30, 30,\.05\);/);
  assert.match(rules(CSS, ".cd-perm.cd-plan.is-live")[0], /border-color: #e9e9e9; box-shadow:/);
  assert.match(rules(CSS, ".cd-plan-body h4:first-child")[0], /padding-bottom: 14px; border-bottom: 1px solid #efefef;/);
  assert.match(rules(CSS, ".cd-plan .cd-perm-q")[0], /margin: 18px 0 10px; padding-top: 16px; border-top: 1px solid #efefef;/);
  assert.match(rules(CSS, ".cd-plan .cd-perm-done")[0], /padding-top: 12px; border-top: 1px solid #efefef;/);
  assert.match(CSS, /\.cd-perm\.cd-plan \{ padding: 16px 16px 14px; \}/);
  assert.match(rules(CSS, "#gfApp .cd-permin > .cd-perm.cd-plan")[0], /border: 1px solid #e5e5e5 !important; border-radius: 18px !important; padding: 20px 22px !important; background: #fff !important; box-shadow: 0 6px 24px rgba\(0, 0, 0, \.09\) !important;/);
  assert.match(CSS, /#gfApp \.cd-permin:has\(> \.cd-plan\) \{ border-radius: 18px; \}/);
  // The dark copy.
  assert.match(DARK, /\.cd-secret \{ border: 1px solid #3d3d3d; background: #1b1b1b \}/);
  assert.match(DARK, /\.cd-perm\.cd-plan \{ border: 1px solid #3c3c3c; background: #262626;/);
  assert.match(DARK, /\.cd-plan-body h4:first-child \{ border-bottom: 1px solid #373737;/);
  assert.match(DARK, /\.cd-plan \.cd-perm-q \{ border-top: 1px solid #373737;/);
  assert.match(DARK, /\.cd-plan \.cd-perm-done \{ border-top: 1px solid #373737 \}/);
  assert.match(DARK, /#gfApp \.cd-permin > \.cd-perm\.cd-plan \{ background: #2d2d2d !important; border-color: #424242 !important;/);
});

const LINES = /^(tl|tl-list|cd-sf-files|cd-sf|cd-sf-live|cd-status|cd-probs|cd-findings|cd-goalline|cd-gh|cd-err|cd-intr|cd-localnote|cd-note|cd-cmd|cd-perm-done|cd-perm cd-elicit)( |$)/; // (chat-look.css)
for (const dark of [false, true]) {
  test("FC6 the page" + (dark ? ", dark" : "") + ": floating items start where Coder's words do and end on one right edge", skip, async () => {
    const browser = await chromium.launch();
    try {
      for (const [name, sel] of PLAYS) {
        const { ctx, p } = await chatPage(browser, { dark });
        await play(p, name, sel);
        const e = await edgesInChat(p, BOXED);
        if (e.ai !== null) assert.ok(Math.abs(e.ai - e.text) <= 1, name + ": Coder's words at " + e.ai + ", column at " + e.text);
        // (2026-12-30: the words are in a bubble with 14 px of room. A card starts at the bubble's edge, a line of words where the bubble's words do.)
        for (const it of e.items) { const at = e.text + (LINES.test(it.name) ? 14 : 0); assert.ok(Math.abs(it.left - at) <= 1, name + ": " + it.name + " starts at " + it.left + ", not at " + at); }
        for (const r of e.rights) assert.ok(Math.abs(r.right - e.right) <= 1, name + ": " + r.name + " ends at " + r.right + ", the chat at " + e.right);
        if (name === "perm") assert.ok(e.items.some((it) => /gf-askc/.test(it.name)), "the ask in the chat was measured");
        if (name === "cards") assert.ok(e.rights.some((r) => /cpx/.test(r.name)) && e.rights.some((r) => /pagecard/.test(r.name)), "plugin and page cards measured");
        if (SHOTS && !dark) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: join(SHOTS, "float-1216-" + name + "-after2.png") }); }
        await ctx.close();
      }
    } finally { await browser.close(); }
  });
}
