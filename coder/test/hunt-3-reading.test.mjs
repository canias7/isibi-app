// A chat read by somebody who may, at its limits; and an answer with a date that is none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readable } from "../src/team-chats.mjs";
import { world } from "./team-fakes.mjs";

test("the last 2,000 lines of a chat are shown; when there are more, it says so", () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => ({ type: "user", text: "line " + i }));
  const at = readable(lines(2000)); assert.equal(at.length, 2000); assert.equal(at[0].text, "line 0");
  const over = readable(lines(2001)); assert.equal(over[0].type, "step"); assert.match(over[0].text, /start of this chat/); assert.equal(over.at(-1).text, "line 2000"); assert.equal(over[1].text, "line 1");
  assert.deepEqual(readable(null), []); assert.deepEqual(readable([null, 7, "x", {}]), []);
  const long = (n, type) => readable([{ type, text: "a ".repeat(n / 2) }])[0].text; assert.equal(long(40000, "user").length, 40000); assert.ok(long(40002, "user").endsWith("…")); assert.equal(long(60000, "text").length, 60000); assert.ok(long(60002, "text").endsWith("…"));
});
test("told to wait until a day that is none: only that they wait", async () => {
  const w = world(); try {
    const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, leo);
    for (const [day, want] of [[1e300, 0], [-5, 0], ["soon", 0], [8.65e15, 0], [-1, 1]]) { w.forward(86400001); const until = want ? w.clock() + 86400000 : day; await leo.post(url + "/ask"); assert.equal((await ana.post(url + "/wait", { uid: leo.id, until })).status, 200); const a = (await leo.get("/team")).d.teams[0].ask; assert.equal(a.answer, "wait"); assert.equal(!!a.until, !!want, String(until)); }
  } finally { w.end(); }
});
