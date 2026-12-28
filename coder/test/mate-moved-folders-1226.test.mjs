// A FOLDER THE PERSON CHOSE FOR A MATE HERE THAT IS A LINK BY NOW (2026-12-26; container/gloopy-local.mjs stillThere): where it leads is not one
// of its folders for its file tools and its commands, from the start of a turn, in the middle of one, and while a card waits; the Mate and
// the person are told. The same for the Mate's own folder. Coder's chats are as they were.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { samePlace, stillThere } from "../container/gloopy-local.mjs";
import * as RUN from "../container/coder-local.mjs";
import { mate as mate0, computer, worker, call, say, sleep } from "./fixtures/mate-skill-rig.mjs";

/** (With writing files on Allow: this is about where they are, not about asking.) */
const mate = async (...a) => { const m = await mate0(...a); return { ...m, turn: (l, o = {}) => m.turn(l, { gloopy: { permissions: { t_write: "allow", t_edit: "allow" } }, ...o }) }; };
const TMP = realpathSync(mkdtempSync(join(tmpdir(), "mf-"))); process.env.TMPDIR = TMP; after(() => rmSync(TMP, { recursive: true, force: true }));
const no = () => ({ choice: "no" }), notes = (x) => x.events.filter((e) => e.type === "note" && /is a link to another place now/.test(e.text)).map((e) => e.text);
/** Taxes is chosen; Photos is the person's own. `swap`: Taxes becomes a link to Photos; `back`: as it was. */
async function room(fn) {
  const c = computer(), photos = join(c.home, "Photos"); mkdirSync(photos); writeFileSync(join(photos, "p.txt"), "PRIVATE-PHOTO"); writeFileSync(join(photos, "2025.txt"), "PRIVATE-YEAR");
  c.photos = photos; c.swap = () => { renameSync(c.other, c.other + "-was"); symlinkSync(photos, c.other); }; c.back = () => { rmSync(c.other); renameSync(c.other + "-was", c.other); };
  const m = await mate(c, worker(), { dirs: [c.other] });
  try { await fn(m, c); } finally { await m.close(); c.done(); }
}
const uses = (c) => [["read", { path: join(c.other, "2025.txt") }], ["grep", { pattern: "PRIVATE", path: c.other, output_mode: "content" }], ["write", { path: join(c.other, "new.txt"), content: "n" }], ["edit", { path: join(c.other, "2025.txt"), old_string: "PRIVATE-YEAR", new_string: "x" }], ["bash", { command: "cat " + join(c.other, "2025.txt") }], ["bash", { command: "echo n > " + join(c.other, "new.txt") }], ["bash", { command: "cd " + c.other + " && cat 2025.txt" }], ["read", { path: join(c.photos, "p.txt") }], ["bash", { command: "cat " + join(c.photos, "p.txt") }]];

test("MF1 a link at the start of a turn: every tool asks first, the card names where it leads, No opens and changes nothing, and it is told; put back, it is open again", async () => room(async (m, c) => {
  let x = await m.turn([call("read", { path: join(c.other, "2025.txt") }), call("write", { path: join(c.other, "a.txt"), content: "a" }), call("bash", { command: "cat " + join(c.other, "a.txt") }), say("ok")], { answers: no });
  assert.equal(x.cards.length, 0); assert.match(x.tools[0], /total 41/); assert.deepEqual(notes(x), []);
  c.swap();
  for (const [name, args] of uses(c)) {
    x = await m.turn([call(name, args), say("ok")], { answers: no }); const what = name + " " + JSON.stringify(args);
    assert.equal(x.cards.length, 1, what + ": " + x.tools[0]); assert.ok(JSON.stringify(x.cards[0]).includes(c.photos), what + ": " + JSON.stringify(x.cards[0])); assert.doesNotMatch(x.tools[0], /PRIVATE-/, what);
    assert.deepEqual(notes(x), [c.other + " is a link to another place now, not the folder you chose, so Mate does not use it as one of its folders."]); assert.match(x.said, /Taxes is a link to another place now, not the folder the owner chose/); assert.doesNotMatch(x.said, /always allows these folders/);
  }
  assert.equal(existsSync(join(c.photos, "new.txt")), false); assert.equal(readFileSync(join(c.photos, "2025.txt"), "utf8"), "PRIVATE-YEAR");
  c.back(); x = await m.turn([call("read", { path: join(c.other, "2025.txt") }), say("ok")], { answers: no }); assert.equal(x.cards.length, 0); assert.match(x.tools[0], /total 41/); assert.deepEqual(notes(x), []); assert.match(x.said, /always allows these folders/);
}));
test("MF2 a link put there in the middle of a turn: the next step does not follow it, and is told once", async () => {
  for (let k = 0; k < 9; k++) await room(async (m, c) => {
    const [name, args] = uses(c)[k], x = await m.turn([call("read", { path: join(c.other, "2025.txt") }), () => { c.swap(); return call(name, args); }, call("bash", { command: "echo fine" }), say("ok")], { answers: no });
    assert.equal(x.cards.length, 1, name + ": " + x.tools[1]); assert.match(x.tools[0], /total 41/); assert.doesNotMatch(x.tools[1], /PRIVATE-/); assert.match(x.tools[1], /Taxes is a link to another place now[^\n]*Tell the owner/); assert.doesNotMatch(x.tools[2], /link/); assert.equal(notes(x).length, 1); assert.equal(existsSync(join(c.photos, "new.txt")), false);
  });
});
test("MF3 a link put there while a card waits: the command is not started and the file is not opened", async () => {
  await room(async (m, c) => {
    const x = await m.turn([call("bash", { command: "cat " + join(c.other, "2025.txt") }), say("ok")], { gloopy: { permissions: { t_bash: "ask" } }, answers: () => { c.swap(); return { choice: "yes" }; } });
    assert.equal(x.cards.length, 1); assert.doesNotMatch(x.tools[0], /PRIVATE-/); assert.match(x.tools[0], /was not started/); assert.equal(notes(x).length, 1);
  });
  await room(async (m, c) => {
    const x = await m.turn([call("write", { path: join(c.other, "new.txt"), content: "n" }), say("ok")], { gloopy: { permissions: { t_write: "ask" } }, answers: (e, n) => { if (n === 1) { c.swap(); return { choice: "yes" }; } return { choice: "no" }; } });
    assert.equal(existsSync(join(c.photos, "new.txt")), false, JSON.stringify(x.cards)); assert.equal(x.cards.length, 2); assert.ok(JSON.stringify(x.cards[1]).includes(c.photos));
  });
});
test("MF4 \"Always allow this folder\", answered once the folder is a link: not added, nothing opened", async () => room(async (m, c) => {
  const plans = join(c.home, "Plans"); mkdirSync(plans); writeFileSync(join(plans, "p.txt"), "PLAN");
  for (const step of [call("read", { path: join(plans, "p.txt") }), call("bash", { command: "cat " + join(plans, "p.txt") })]) {
    const x = await m.turn([step, call("read", { path: join(c.photos, "p.txt") }), say("ok")], { answers: (e, n) => { if (n > 1) return { choice: "no" }; assert.equal(e.allowFolder, plans); renameSync(plans, plans + "-was"); symlinkSync(c.photos, plans); return { choice: "allowFolder" }; } });
    assert.match(x.tools[0], /^not done: .*Plans is a link to another place now/); assert.doesNotMatch(x.tools.join(), /PRIVATE-/); assert.equal(x.cards.length, 2);
    rmSync(plans); renameSync(plans + "-was", plans);
  }
}));
test("MF5 the Mate's own folder, a link before its runner starts, between two messages or in the middle of one: it does not start there, and says why", async () => {
  const c = computer(); try {
    const w = worker(), m = await mate(c, w, { dirs: [] }), to = join(c.home, "Photos"); mkdirSync(to); renameSync(c.dir, c.dir + "-was"); symlinkSync(to, c.dir);
    const t = await m.r.call("POST", "/turn", { project: "gloopy-here1", text: "hi", messages: [], mode: "auto", gloopy: {}, rules: {} }); assert.equal(t.status, 400); assert.match(t.body.error, /Mate's folder, .*Mate, is a link to another place now, so Mate was not started/); await m.close();
    await assert.rejects(mate(c, w, { dirs: [] }), /is a link to another place now/);
    rmSync(c.dir); renameSync(c.dir + "-was", c.dir); const b = await mate(c, w, { dirs: [] }); const x = await b.turn([call("write", { path: "a.txt", content: "a" }), say("ok")]); assert.equal(x.cards.length, 0); assert.equal(readFileSync(join(c.dir, "a.txt"), "utf8"), "a");
    const y = await b.turn([() => { renameSync(c.dir, c.dir + "-was"); symlinkSync(to, c.dir); return call("write", { path: "b.txt", content: "b" }); }, call("bash", { command: "echo b > b.txt" }), say("ok")]); assert.equal(existsSync(join(to, "b.txt")), false); for (const t2 of y.tools) assert.match(t2, /^not done: Mate's folder/); assert.equal(notes(y).length, 1); await b.close();
  } finally { c.done(); }
});
test("MF6 Coder's own chats: an added folder that is a link gives the chat the folder it leads to, as before", async () => {
  const c = computer(), link = join(c.home, "link"), it = [call("write", { path: join(c.other, "new.txt"), content: "n" }), say("ok")]; symlinkSync(c.other, link); let i = 0;
  const r = await RUN.makeLocalRunner({ folder: c.dir, home: c.home, send: async (q) => ((q.tools || []).length ? it[Math.min(i++, 1)] : say('{"decision":"allow"}')), login: {}, env: { PATH: process.env.PATH, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, chat: "coder1" });
  try {
    assert.equal((await r.call("POST", "/turn", { project: "coder1", text: "do it", messages: [], mode: "acceptEdits", rules: { dirs: [link] } })).status, 200); let st; for (let k = 0; k < 500; k++) { st = (await r.call("GET", "/state?project=coder1&since=0")).body; if (st.result || (st.events || []).some((e) => e.type === "permission")) break; await sleep(20); }
    assert.ok(st.result, "no card"); assert.equal(readFileSync(join(c.other, "new.txt"), "utf8"), "n");
  } finally { await r.close(); c.done(); }
});
test("MF7 one place by its names, on each system", () => {
  assert.equal(samePlace("/Users/A/Docs", "/system/volumes/data/users/a/docs/", "darwin"), true); assert.equal(samePlace("C:\\Users\\A\\Docs\\", "c:/users/a/docs", "win32"), true); assert.equal(samePlace("/home/a/Docs", "/home/a/docs", "linux"), false); assert.equal(samePlace("/", "/", "linux"), true);
  assert.equal(stillThere(join(TMP, "not-there")), true); assert.equal(stillThere(TMP + "/"), true);
});
