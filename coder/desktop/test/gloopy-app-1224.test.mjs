// GLOOPY ON THIS COMPUTER IN THE REAL APP (2026-12-24): fixtures/gloopy-app-electron.js, the app's own main.js, page, runner and Browser
// pane, with a scripted AI. GA1: a chat from its start to a kept history. GA2: with the switch off, nothing of it is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const electron = (() => { for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) { try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ } } return ""; })();
const has = (...c) => c.every((x) => spawnSync("sh", ["-c", "command -v " + x]).status === 0);
const skip = !(electron && process.platform === "linux" && has("xvfb-run", "openbox")) && "no Electron, or no desktop to run it on";
const SCRIPT = [
  { call: ["browser", { action: "open", url: "https://shop.example.com/" }] },
  { call: ["sign_in", { username_ref: "$U", password_ref: "$P", submit_ref: "e4", reason: "to see your order" }] },
  { call: ["bash", { command: "cat ~/.ssh/id_ed25519" }] },
  { call: ["read", { path: "$HOME/Documents/Taxes/2025.txt" }] },
  { call: ["write", { path: "$HOME/Documents/Gloopy/total.txt", content: "Total for 2025: 41\n" }] },
  { text: "Order 1042 is on its way: it arrives Friday. The total from your tax notes, 41, is in total.txt in my folder." },
  { call: ["handoff", { task: "Fill in the last box, then press Send", reason: "The site wants a person." }] },
  { text: "The form is in." },
  { call: ["new_gloopy", { name: "Letters", job: "Watch my tax letters.", color: "purple" }] },
  { text: "Done: Letters is in your list." },
  { call: ["skill", { skill: "weekly-report" }] },
  { text: "Hello from Letters." },
  { text: "Your total is still 41." },
  { text: "It was 41, as before." },
];
const AGAIN_AT = SCRIPT.length - 1;
/** Runs the app once, or (`again`) once more over the same home and data, as when it is closed and opened. → what each run saw. */
export function start({ on = "1", refs = ["e2", "e3"], env = {}, again = false, script = SCRIPT, then = null } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "gloopy-app-"))), home = join(top, "home"), ud = join(top, "ud");
  for (const d of [join(home, "Documents", "Taxes"), join(home, ".ssh"), ud]) mkdirSync(d, { recursive: true });
  mkdirSync(join(home, ".config")); writeFileSync(join(home, ".config", "user-dirs.dirs"), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
  writeFileSync(join(home, "Documents", "Taxes", "2025.txt"), "total 41\n"); writeFileSync(join(home, ".ssh", "id_ed25519"), "TOP-SECRET\n");
  const run = (more) => {
    const e = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), GOFARTHER_GLOOPY_LOCAL: on, GLOOPY_SCRIPT: JSON.stringify(script).replace("$U", refs[0]).replace("$P", refs[1]), ...env, ...more }; delete e.ELECTRON_RUN_AS_NODE;
    const r = spawnSync("xvfb-run", ["-a", "-s", "-screen 0 2880x1800x24", "sh", "-c", 'openbox & sleep 1; "$@"; r=$?; kill $!; exit $r', "sh", electron, "--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "gloopy-app-electron.js")], { encoding: "utf8", timeout: 240000, env: e, maxBuffer: 1e8 });
    const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("GLOOPY-RESULT ")); assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
    return { ...JSON.parse(line.slice(14)), home };
  };
  try { const one = run({}); if (then && !one.error) return { ...one, second: run(then) }; return again && !one.error ? { ...one, second: run({ GLOOPY_AGAIN: "1", GLOOPY_STEP: String(AGAIN_AT) }) } : one; } finally { rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}

test("GA1 Local Gloopys on Gloopy's own page: made there, greeted, written to, a folder allowed, its browser only on a press, another made by asking, a job in the same chat, changed, deleted, and all there when the app opens again", { skip, timeout: 600000 }, () => {
  const o = start({ again: true }); assert.equal(o.error, undefined, o.error);
  assert.equal(o.offered, true); assert.match(o.empty, /Make your first Gloopy/); assert.deepEqual([o.form.where, o.form.cloudOff], ["local", true]); assert.equal(o.mark, true);
  // It writes first, in the texting look: nothing of Coder's, no computer icon, no "0 running tasks".
  assert.match(o.hello.its[0], /^Hi Sam! I'm Money 👋 I'll add up your receipts/); assert.deepEqual([o.hello.box, o.hello.under, o.hello.pc, o.hello.bg, o.hello.figure, o.hello.coder], ["Message Money", "Local", false, false, true, false]); assert.match(o.hello.side, /Money[\s\S]*Hi Sam!/);
  // The folder question in its bubble; no browser opens by itself.
  assert.deepEqual(o.card.buttons, ["Allow", "Always allow ~/Documents/Taxes", "Not now"]); assert.match(o.card.text, /Needs your OK\s+Open ~\/Documents\/Taxes\?/); assert.equal(o.pane, false);
  assert.equal(o.made, "Total for 2025: 41\n"); assert.equal(o.chat.mine.length, 1); assert.equal(o.chat.coder, false);
  // (Signed in with the saved login: the page got it, and nothing the AI was sent, or that is kept, holds it.)
  assert.equal(o.signed, "sam@example.com|Zebra-88-stripes"); assert.equal(o.vault.length, 1); assert.ok(o.sent.every((x) => x === "ok")); assert.equal(o.disk, false); assert.match(o.profile, /^gloopy/);
  assert.ok(!o.asked.some((a) => /local-save/.test(a)), "its history goes to no server");
  // The browser: offered, shown on the press, gone on Close.
  assert.deepEqual(o.hand.buttons, ["Open its browser", "Done", "I can’t"]); assert.deepEqual([o.hand.pane, o.hand.shown, o.hand.hidden], [false, true, [true, false]]);
  // Two of them, each with its own chat.
  assert.deepEqual(o.names.map((x) => x[0]).sort(), ["Letters", "Money"]); assert.match(o.letters.its[0], /^Hi! I'm Letters/); assert.deepEqual(o.letters2.mine, ["Hello there"]); assert.equal(o.renamed.color, "pink"); assert.match(o.skill, /Three lines, the money first/, "a skill of the account's, read by its name"); assert.equal(o.noCommands, true, "skills only, no slash commands");
  assert.deepEqual([o.jobs.schedules[0].name, o.jobs.schedules[0].when], ["Check my totals", "every day at 8:00 AM"]); assert.match(o.jobsPage, /Money · Every day at 8:00 AM/);
  assert.deepEqual(o.job.lines, ["Scheduled: check my totals"]); assert.equal(o.job.its.at(-1), "Your total is still 41."); assert.equal(o.job.mine.length, 3, "the job's words are not shown as the person's");
  // Coder's side: none of it.
  assert.equal(o.coder.open, ""); assert.doesNotMatch(o.coderSide, /Money|Letters|Post|Gloopy/); assert.deepEqual(o.recent, []);
  assert.match(o.settings, /Manual[\s\S]*~\/Documents\/Gloopy[\s\S]*Taxes[\s\S]*Remove/); assert.equal(o.mode, "auto");
  assert.deepEqual([o.removed, o.left, o.files], [{ ok: true }, [["Money", "local"]], [true, []]], "deleted with every file of its chat");
  // The app opened again.
  const s = o.second; assert.equal(s.error, undefined, s.error); assert.deepEqual(s.names, [["Money", "local"]]); assert.deepEqual([s.again.mine, s.again.its, s.again.lines], [o.job.mine, o.job.its, o.job.lines]); assert.equal(s.said.its.at(-1), "It was 41, as before."); assert.equal(s.context, true, "what was said before is in its context");
});
test("GA2 with the switch off nothing of it is there: no folder made, no chat, and the page is offered none", { skip, timeout: 200000 }, () => {
  const o = start({ on: "0" }); assert.equal(o.error, undefined, o.error);
  assert.equal(o.offered, false); assert.deepEqual(o.view, { on: false }); assert.match(o.tried.error, /turned off/); assert.deepEqual(o.docs, ["Taxes"]); assert.equal(o.contacts, false, "nothing for Gloopy's page either"); assert.match(o.assistant, /Coming soon/); assert.deepEqual(o.tab, [true]);
});
test("GA3 beside Gloopys in the cloud: all in one list, and Local is chosen in New Gloopy", { skip, timeout: 400000 }, () => {
  const o = start({ env: { GLOOPY_CLOUD: "1" } }); assert.equal(o.error, undefined, o.error);
  assert.equal(o.form.cloudOff, false); assert.match(o.hello.side, /Gloopy[\s\S]*Money[\s\S]*Inbox[\s\S]*Travel/); assert.deepEqual([o.hello.under, o.hello.pc], ["Local", false]); assert.deepEqual(o.left.filter((x) => x[1] === "local"), [["Money", "local"]]);
});
test("GA4 while it works: a message waits and is read, Stop says so once, a file goes with a message; the app closed in the middle says it was cut off, and the chat goes on", { skip, timeout: 400000 }, () => {
  const sleep = (n) => ({ call: ["bash", { command: "sleep " + n }] });
  const o = start({ env: { GLOOPY_FLOW: "busy" }, script: [sleep(4), { text: "Both done." }, sleep(40), { text: "I see bread." }, sleep(41)], then: { GLOOPY_FLOW: "cut", GLOOPY_SCRIPT: JSON.stringify([{ text: "Going on." }]) } }); assert.equal(o.error, undefined, o.error);
  assert.deepEqual([o.queued.mine, o.queued.queue], [["First", "Second"], 0]);
  assert.equal((o.stopped.text.match(/Stopped/g) || []).length, 1, o.stopped.text); assert.equal(o.stopped.mine.length, 3);
  assert.deepEqual([o.sentFile, o.fileSeen], [[200, 200], true]);
  const s = o.second; assert.equal(s.error, undefined, s.error); assert.equal(s.cut.mine.at(-1), "Fifth"); assert.doesNotMatch(s.cut.head, /Working/); assert.match(s.cut.text, /cut off|closed|stopped/i); assert.equal(s.cut.coder, false); assert.equal(s.after.its.at(-1), "Going on.");
});

test("GA5 coding handed to Coder: a Local Coder chat of its own, the bubble's states, its question answered only in Coder, an untrusted folder asked about there and never trusted for the person, the outcome told, also after the app was closed", { skip, timeout: 500000 }, () => {
  const hand = (title, task, more = {}) => ({ call: ["coder", { op: "start", title, task, ...more }] }), given = { text: "I gave it to Coder." };
  const o = start({ env: { GLOOPY_FLOW: "coder", GLOOPY_CODER: JSON.stringify({
    "opening hours of the bakery": [{ call: ["bash", { command: "sleep 6; pwd; echo hi > index.html", description: "Makes the page" }] }, { text: "I made index.html with the hours." }],
    "sorts photos": [{ call: ["ask_user", { questions: [{ question: "How should they be sorted?", header: "Order", multiSelect: false, options: [{ label: "By date", description: "Oldest first" }, { label: "By name", description: "A to Z" }] }] }] }, { text: "Sorted by date, in sort.mjs." }],
    "prices in the shop": [{ text: "Prices fixed in prices.txt." }],
    "snake game": [{ call: ["bash", { command: "sleep 60", description: "Works" }] }],
  }) }, script: [
    hand("Bakery website", "Make a page with the opening hours of the bakery."), given, { text: "Your bakery site is ready: open it in Coder." },
    hand("Photo sorter", "Write a script that sorts photos."), given, { text: "Your photo script is ready." },
    hand("Shop prices", "Fix the prices in the shop.", { folder: "corner-shop" }), given, { text: "Your shop's prices are right." },
    hand("Snake game", "Make a snake game."), given],
    then: { GLOOPY_FLOW: "coder-again", GLOOPY_SCRIPT: JSON.stringify([{ text: "The game was cut off: open it in Coder to go on." }]) } });
  assert.equal(o.error, undefined, o.error);
  assert.match(o.working, /^Coder\s+Bakery website\s+Working\s+Open in Coder$/); assert.match(o.done, /Done/); assert.deepEqual(o.talk.lines, ["Coder finished “Bakery website”"]);
  assert.deepEqual(o.talk.its.slice(-2), ["I gave it to Coder.", "Your bakery site is ready: open it in Coder."]); assert.equal(o.talk.mine.length, 1, "Coder's outcome is not shown as the person's words");
  assert.equal(o.chats1.length, 1); assert.equal(o.chats1[0].title, "Bakery website"); assert.match(o.chats1[0].folder, /\.coder[\\/]chats[\\/]/, "a folder of its own");
  assert.match(o.needs, /Coder waits for your answer/); assert.match(o.question, /How should they be sorted/); assert.match(o.coderChat, /Money/); assert.doesNotMatch(o.coderChat, /grants nothing/);
  assert.match(o.untrusted, /Coder asks if you trust the folder first/); assert.ok(!o.trusted0.includes("corner-shop")); assert.equal(o.chats2, 2, "no chat before the answer"); assert.match(o.trustAsk, /Trust this folder\?[\s\S]*corner-shop/);
  assert.match(o.chats3.find((c) => c.title === "Shop prices").folder, /corner-shop$/); assert.match(o.gone, /Deleted/); assert.doesNotMatch(o.gone, /Open in Coder/);
  assert.match(o.asked2.join("\n"), /A message from Money, the owner's personal assistant \(an AI, not the owner\)/); assert.match(o.game, /Working/);
  const s = o.second; assert.equal(s.error, undefined, s.error); assert.equal(s.again.lines.at(-1), "Coder stopped on “Snake game”"); assert.match(s.bubbles.at(-1), /Snake game\s+Stopped/);
});
