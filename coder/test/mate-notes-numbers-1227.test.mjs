// A CARD NUMBER, A BANK ACCOUNT NUMBER (IBAN), A SECURITY CODE OR A PIN IS NEVER KEPT IN A MATE'S MEMORY (2026-12-27), however it gets
// there: written by the Mate, by a command, saved by hand, or brought from another assistant. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { run as hereRun, computer, call as callHere } from "./fixtures/mate-here-run.mjs";
import { payNumber, keptNotes, factsOf, looksSecret, leftOutWords } from "../container/mate-core.mjs";
import { GLOOPY_ID } from "../container/gloopy-chats.mjs";

const CARD = "4539 5787 6362 1486", IBAN = "DE75512108001245126199", P = "projects/" + GLOOPY_ID + "/";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const at = (q) => (/(\/[^\s"'`)]*MEMORY\.md)/.exec(JSON.stringify(q.messages)) || [])[1];

test("NN1 what counts: a card, an IBAN, a security code, a PIN; not a phone, an order, a date, a zip or an address in India", () => {
  for (const s of ["Card " + CARD, "Visa,4539578763621486,home", "Pay to " + IBAN, "IBAN DE75 5121 0800 1245 1261 99", "PIN: 4821", "her pin is 4821", "CVV 123", "the security code is 9917"]) { assert.equal(payNumber(s), true, s); assert.equal(looksSecret(s), true, s); }
  for (const s of ["Phone +1 305 555 0142", "Order 1234567890123456", "Born 1990-04-12", "Zip 33101", "Pin code 110001, New Delhi", "Pin the 2 best ones", "Card ending in 1486", "Has 3 dogs", "Rent is $1,250 on the 1st"]) assert.equal(payNumber(s), false, s);
});
test("NN2 notes lose only the new lines with one; what was there stays; a pasted memory leaves them out and counts them", () => {
  assert.deepEqual(keptNotes("- tea\n- PIN: 4821\n- card " + CARD + "\n- milk", "- PIN: 4821"), { text: "- tea\n- PIN: 4821\n- milk", out: 1 });
  const f = factsOf("- Lives in Miami\n- IBAN " + IBAN + "\n- Security code is 9917\n- Visa " + CARD); assert.deepEqual([f.facts, f.secrets], [["Lives in Miami"], 3]);
  assert.match(leftOutWords(1), /^1 line was left out/); assert.match(leftOutWords(2), /^2 lines were/);
});
test("NN3 through the real Worker and machine, every row on Always allow: a write is refused in words, a command's line is taken out and the person told, a save by hand says why", { timeout: 60_000 }, async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const notes = async () => String((await r.json("gloopy/notes")).notes || ""), tool = (id) => String(([...r.seen].reverse().map((q) => q.messages.find((x) => x.role === "tool" && x.tool_call_id === id)).find(Boolean) || {}).content || "");
    const go = async (l) => { let i = 0; r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); const s = l[Math.min(i++, l.length - 1)]; return typeof s === "function" ? s(q) : s; }; await r.send(GLOOPY_ID, "remember this"); return r.until(GLOOPY_ID); };
    await go([(q) => say("", [call("write", { path: at(q), content: "- likes tea\n- card " + CARD + "\n" }, "w1")]), (q) => say("", [call("write", { path: at(q), content: "- likes tea\n" }, "w2")]), say("ok")]);
    assert.match(tool("w1"), /^not written: .*never kept in memory/); assert.equal((await notes()).trim(), "- likes tea");
    const s = await go([(q) => say("", [call("bash", { command: "printf -- '- PIN: 4821\\n- likes milk\\n- " + IBAN + "\\n' >> " + at(q) }, "b1")]), say("ok")]);
    assert.match(await notes(), /likes milk/); assert.match(await notes(), /likes tea/); assert.doesNotMatch(await notes(), /4821|DE75/); assert.ok(s.events.some((e) => e.type === "note" && /^2 lines were left out of memory/.test(e.text)), JSON.stringify(s.events).slice(-900));
    const no = await r.json("gloopy/notes", { method: "POST", body: { notes: "- CVV 123" } }); assert.equal(no.status, 400); assert.match(no.error, /never kept in memory/); assert.match(await notes(), /likes tea/);
    assert.equal((await r.json("gloopy/chats/" + GLOOPY_ID + "/memory", { method: "POST", body: { memory: "card " + CARD } })).status, 400);
    assert.equal((await r.json(P + "permissions")).permissions.t_memory, "allow");
  } finally { r.stop(); }
});
test("NN4 on the person's own computer the same: its own notes file and the shared one", { timeout: 60_000 }, async () => {
  const c = computer();
  try {
    let file = ""; const x = await hereRun(c, [(q) => { file = at(q); return callHere("write", { path: file, content: "- likes tea\n- pin is 4821\n" }, "w1"); }, () => callHere("bash", { command: "printf -- '- likes milk\\n- " + CARD + "\\n' >> '" + file + "'" }, "b1"), say("ok")], { gloopy: { permissions: {} } });
    assert.match(x.tools[0], /^not written: /); const now = readFileSync(file, "utf8"); assert.match(now, /likes milk/); assert.doesNotMatch(now, /4539|4821/); assert.ok(x.events.some((e) => e.type === "note" && /^1 line was left out/.test(e.text)), JSON.stringify(x.events).slice(-900));
  } finally { c.done(); }
});
