// STOP LEAVES WHAT RUNS IN THE BACKGROUND (2026-12-30), in a chat on the computer: the page over the desktop app's own code and its real
// runner, with real commands (fixtures/real-desk.mjs) and a scripted AI.
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { wait } from "./tool-line-kit.mjs";
import { realDesk, says, runs, alive, until } from "./fixtures/real-desk.mjs";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const skip = { skip: !chromium && "playwright not installed", timeout: 240000 };
if (!chromium && process.env.CODER_TESTS_NEED_BROWSER === "1") throw new Error("this test needs a browser");
let B = null; test.after(async () => { if (B) await B.close(); });
const desk = async (answer, o) => realDesk(B = B || await chromium.launch(), answer, o);
/** The process a command wrote down as it began. */
const pidOf = async (x, name) => { const f = join(x.folder, name); await until(() => existsSync(f) && /^\d+\s/.test(readFileSync(f, "utf8"))); return Number(readFileSync(f, "utf8")); };
const SERVER = (name, more = {}) => runs(`echo $$ > ${name}; exec sleep 300`, { description: name === "server" ? "Start the shop server" : "Run the long check", ...more });
const stopped = async (x) => ((await x.words()).match(/^\s*Stopped\.(?: Resume)?\s*$/gm) || []).length;
/** `[step1]` starts the server in the background, `[step2]` waits on a long command, `[step3]` only answers. */
const AI = (words, done) => (/\[step1\]/.test(words) ? (done ? says("The server is up.") : SERVER("server", { run_in_background: true })) : /\[step2\]/.test(words) ? (done ? says("The check is over.") : SERVER("check")) : says("I am still here."));

test("BS1 Stop ends the turn and its own command; the server in the background goes on, can be stopped by itself, and the next message is answered", skip, async () => {
  const x = await desk(AI);
  try {
    await x.send("[step1] start it"); const server = await pidOf(x, "server"); await x.idle();
    assert.ok(await until(async () => /1 running task/.test(await x.link())), await x.link());
    await x.send("[step2] check it"); const check = await pidOf(x, "check"); await x.working();
    await x.p.click("#gfApp #cdStop"); await x.idle();
    assert.ok(await until(() => !alive(check), 5000), "the turn's own command ended");
    await wait(4500); // (longer than the desktop app gives an ended runner's programs)
    assert.equal(alive(server), true, "the server went on");
    assert.equal(await stopped(x), 1, await x.words()); assert.match(await x.link(), /1 running task/);
    // (It is one chat still: the next message is answered, and knows what came before.)
    await x.send("[step3] are you there"); await x.idle(); assert.match(await x.words(), /I am still here\./); assert.match(x.asked.at(-1), /\[step2\] check it/); assert.equal(alive(server), true);
    // (Nothing twice, now and after the page is read again.)
    const count = async () => { const w = await x.words(); return ["[step1]", "[step2]", "[step3]", "I am still here."].map((t) => w.split(t).length - 1); };
    assert.deepEqual(await count(), [1, 1, 1, 1]); await x.reload(); assert.deepEqual([await count(), await stopped(x)], [[1, 1, 1, 1], 1]);
    assert.ok(await until(async () => /1 running task/.test(await x.link())));
    await x.p.click("#gfApp .cd-bglink"); await x.p.click('#gfApp [data-bg-kind="commands"]'); await x.p.click("#gfApp .cd-bgp-stop"); assert.ok(await until(() => !alive(server)), "its own Stop ends it");
    assert.ok(await until(async () => /^0 running tasks/.test(await x.link())), await x.link());
  } finally { await x.end(); }
});

test("BS2 the chat opened again right after a Stop shows the stopped turn once", skip, async () => {
  const x = await desk(AI);
  try {
    await x.send("[step1] start it"); const server = await pidOf(x, "server"); await x.idle();
    await x.send("[step2] check it"); await pidOf(x, "check"); await x.p.click("#gfApp #cdStop"); await x.idle(); await until(() => x.chat.saves.some((s) => s.partial !== true && JSON.stringify(s.events).includes("Stopped.")));
    const saves = x.chat.saves.length; await x.reload(); await wait(1500);
    const w = await x.words(); assert.deepEqual([w.split("[step2]").length - 1, await stopped(x), x.chat.saves.length], [1, 1, saves], w); assert.equal(alive(server), true);
  } finally { await x.end(); }
});

test("BS3 with nothing in the background, Stop ends the chat's runner as before", skip, async () => {
  const x = await desk(AI);
  try {
    await x.send("[step2] check it"); const check = await pidOf(x, "check"), runner = [...x.pids].at(-1); await x.p.click("#gfApp #cdStop"); await x.idle();
    assert.ok(await until(() => !alive(check) && !alive(runner), 12000), "both ended"); assert.equal(await stopped(x), 1);
  } finally { await x.end(); }
});

test("BS4 a turn that does not end by itself is ended by Stop all the same, with what the chat had in the background", skip, async () => {
  let stuck = false;
  const x = await desk(AI, {}); const call = x.local.call;
  // (A runner that says it still works, whatever it is told: hung in the middle of its turn.)
  x.local.call = async (a) => { const r = await call(a); if (stuck && /^\/(state|bgstate)/.test(a.path) && r.body) { delete r.body.result; r.body.running = true; } return r; };
  try {
    await x.send("[step1] start it"); const server = await pidOf(x, "server"); await x.idle(); await x.send("[step2] check it"); await pidOf(x, "check");
    stuck = true; await x.p.click("#gfApp #cdStop"); await x.idle();
    assert.ok(await until(() => x.log.includes("stop"), 30000)); assert.ok(await until(() => !alive(server)), "nothing of a stuck runner is left"); assert.ok(await until(async () => (await stopped(x)) === 1), await x.words());
  } finally { await x.end(); }
});

test("BS5 Stop in the first moment of a message: nothing of it runs, the server goes on, and the message is there once after a reload", skip, async () => {
  for (const where of ["setup", "/turn"]) {
    const x = await desk(AI);
    try {
      await x.send("[step1] start it"); const server = await pidOf(x, "server"); await x.idle(); assert.ok(await until(async () => /1 running task/.test(await x.link())));
      let go; x.hold[where] = new Promise((ok) => { go = ok; });
      await x.send("[step2] check it"); await x.working(); if (where === "/turn") await until(() => x.log.filter((l) => l === "/turn").length === 2); else await wait(400);
      await x.p.click("#gfApp #cdStop"); await wait(300); x.hold[where] = null; go(); await x.idle(); await wait(4500);
      assert.equal(alive(server), true, where + ": the server went on"); assert.equal(existsSync(join(x.folder, "check")) && alive(Number(readFileSync(join(x.folder, "check"), "utf8"))), false, where + ": nothing of the message runs"); assert.equal(await stopped(x), 1, where);
      await x.reload(); await wait(1200); const w = await x.words(); assert.deepEqual([w.split("[step2]").length - 1, await stopped(x)], [1, 1], where + ": " + w);
      await x.send("[step3] and now"); await x.idle(); assert.match(await x.words(), /I am still here\./);
    } finally { await x.end(); }
  }
});

test("BS6 the chat deleted: what it had in the background ends", skip, async () => {
  const x = await desk(AI);
  try {
    await x.send("[step1] start it"); const server = await pidOf(x, "server"); await x.idle();
    await x.send("[step2] check it"); await pidOf(x, "check"); await x.p.click("#gfApp #cdStop"); await x.idle(); assert.equal(alive(server), true);
    await x.p.hover(`.gf-item[data-chat="${x.id}"]`); await x.p.click(`[data-rowmenu="${x.id}"]`); await x.p.click(`[data-delete="${x.id}"]`); await x.p.click(".cd-sure-yes");
    assert.ok(await until(() => !alive(server), 12000));
  } finally { await x.end(); }
});
