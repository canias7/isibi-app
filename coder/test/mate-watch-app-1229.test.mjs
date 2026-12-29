// A MAIL OR CALENDAR ALERT STAYS WITH ITS APP (2026-12-29, src/gloopy-watches.mjs): when that app can't be looked at it says so, and another one that
// is connected is never looked at in its place. The real Worker with pretend apps. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { watchAsk, watchTick, readWatches, watchesKey } from "../src/gloopy-watches.mjs";
import { setConnectorState, removeConnector } from "../src/coder-mcp.mjs";
import { place, WHO } from "./fixtures/mate-apps.mjs";

const list = (name) => [{ name, title: "Search", description: "Search", annotations: { readOnlyHint: true }, inputSchema: { type: "object", properties: { query: { type: "string" } } } }];
async function mails() {
  const box = { gmail: [{ id: "g1", subject: "old", date: "2026-12-01T00:00:00Z" }], outlook: [{ id: "o1", subject: "old", date: "2026-12-01T00:00:00Z" }] };
  const r = await place({ gmail: list("search_threads"), outlook: list("search_messages") }); r.answer = (q, app) => ({ content: [{ type: "text", text: JSON.stringify({ messages: box[app] }) }] });
  await r.perm("gmail", "search_threads", "allow"); await r.perm("outlook", "search_messages", "allow");
  let now = Date.now(); const told = [], coder = async (q) => { told.push(JSON.parse(await q.text()).text); return Response.json({ ok: true }); };
  r.id = async (n) => (await r.apps()).find((c) => c.name === n).id; r.ask = (b) => watchAsk(r.env, r.b, { uid: WHO.id, email: WHO.email, chat: "gloopy-main", page: true }, b, { fetchFn: r.fetchFn, now, coder });
  r.tick = async () => { now += 16 * 60_000; r.calls.length = 0; told.length = 0; const o = await watchTick(r.env, { coder, fetchFn: r.fetchFn, only: () => true }, now), w = (await readWatches(r.env, WHO.id, now))[0]; return { ...o, at: r.calls.map((c) => c.app), w, told: told.join("\n") }; };
  r.mail = (app, id, subject) => box[app].push({ id, subject, date: new Date(now).toISOString() }); r.notes = () => r.events().filter((e) => e.type === "note").map((e) => e.text);
  const a = await r.ask({ action: "add", kind: "mail", task: "Tell me when my bank writes" }); assert.equal(a.ok, true, a.error); assert.equal(a.watch.app, "Gmail"); r.watch = a.watch.id;
  return r;
}

test("WA1 Gmail set to Ask, turned off or disconnected: Outlook is not looked at instead; it is said once in the chat, and what came is told when Gmail is back", async () => {
  const r = await mails(); assert.deepEqual((await r.tick()).at, ["gmail"]); const gmail = await r.id("Gmail");
  await r.perm("gmail", "search_threads", "ask"); r.mail("gmail", "g2", "Card blocked"); r.mail("outlook", "o2", "Newsletter");
  let t = await r.tick(); assert.deepEqual(t.at, []); assert.equal(t.found, 0); assert.match(t.w.trouble, /^Gmail: “Search” is not set to Always allow/); assert.equal(t.w.app, "Gmail"); await r.tick(); assert.equal(r.notes().length, 1);
  await r.perm("gmail", "search_threads", "allow"); t = await r.tick(); assert.deepEqual(t.at, ["gmail"]); assert.equal(t.found, 1); assert.match(t.told, /Card blocked/); assert.doesNotMatch(t.told, /Newsletter/); assert.equal(t.w.trouble, undefined);
  await setConnectorState(r.b, "u1", gmail, { disabled: true, side: "mates" }); t = await r.tick(); assert.deepEqual(t.at, []); assert.equal(t.w.trouble, "Gmail is turned off in Plugins."); assert.match(r.notes().at(-1), /can’t be looked at now\. Gmail is turned off in Plugins\.$/);
  await setConnectorState(r.b, "u1", gmail, { disabled: false, side: "mates" }); assert.deepEqual((await r.tick()).at, ["gmail"]);
  await removeConnector(r.b, "u1", gmail, "mates"); t = await r.tick(); assert.deepEqual(t.at, []); assert.equal(t.w.trouble, "Connect Gmail in Plugins first.");
  // Its app is gone: changed by the person, it takes the one that is there.
  const e = await r.ask({ action: "edit", id: r.watch, from: "bank" }); assert.equal(e.ok, true, e.error); assert.equal(e.watch.app, "Outlook"); assert.deepEqual((await r.tick()).at, ["outlook"]);
});
test("WA2 changed in what it looks for, or one from before: the same app still", async () => {
  const r = await mails(); let e = await r.ask({ action: "edit", id: r.watch, from: "bank" }); assert.equal(e.watch.app, "Gmail");
  await r.perm("gmail", "search_threads", "ask"); e = await r.ask({ action: "edit", id: r.watch, from: "my bank" }); assert.equal(e.ok, false); assert.match(e.error, /^Gmail: “Search” is not set to Always allow/);
  const k = watchesKey("u1"), d = r.b.read(k); delete d.items[0].appId; await r.b.put(k, JSON.stringify(d)); const t = await r.tick(); assert.deepEqual(t.at, []); assert.match(t.w.trouble, /^Gmail: /);
});
