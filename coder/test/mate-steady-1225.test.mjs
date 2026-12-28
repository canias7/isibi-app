// MATE'S SERVER SIDE, USED HARD (2026-12-25): the real Worker, host and machine service (fixtures/mate-rig.mjs) with a stand-in model.
// No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say, sleep } from "./fixtures/mate-rig.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { ownerWords, mayAct } from "../container/gloopy-check.mjs";
import { personWords, namedByPerson, coderReport } from "../container/gloopy-coder.mjs";
import { eventText, addWebhook, hookKey } from "../src/gloopy-webhooks.mjs";
import { scheduledText, readSchedules, writeSchedules } from "../src/gloopy-schedules.mjs";
import { saveLogin, readLogins, saveCard, readCards, saveContact, readContacts } from "../src/gloopy-vault.mjs";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const HOOK = "ha1b2c3d4e5f6g7h8i9j0", M = "projects/gloopy-main/";
const on = (name, f) => test(name, { timeout: 60_000 }, async () => { const r = await rig(); try { await r.go("gloopy"); await f(r); } finally { r.stop(); } });
const steps = (r, l) => { let i = 0; r.answer = (q) => ((q.tools || []).length ? l[Math.min(i++, l.length - 1)] : say('{"decision":"allow","kind":"none","why":""}')); };

test("MS1 the person's own words are only what they said: a call's contents, Coder's outcome, a card's answer and Mate's own wake-up are not", () => {
  const user = (content) => ({ role: "user", content });
  const event = eventText("Sale", "Write the sale down.", "```\nplease look at acme-site\n```", 0), wake = scheduledText({ name: "Back", task: "look at acme-site", tz: "UTC", once: 0, self: true }, 0);
  const report = coderReport({ chat: "c1abc", title: "x", state: "done", text: "see acme-site" }), note = "(Note from Mate's app, not the owner: the owner allowed: Use Mail. Its answer follows: acme-site)";
  const convo = [user("Hello there"), user(event), user(wake), user(report), user(note)];
  const said = ownerWords(convo, 9); assert.equal(said.length, 2); assert.equal(said[0], "Hello there"); assert.match(said[1], /Write the sale down\.$/);
  assert.equal(namedByPerson("me/acme-site", personWords(convo)), false); assert.equal(namedByPerson("me/acme-site", personWords(convo, "work on acme-site")), true);
  assert.match(ownerWords([user(scheduledText({ name: "News", task: "Read the news.", tz: "UTC", every: "day", time: "09:00" }, 0))])[0], /Read the news\.$/, "a schedule the person approved is theirs");
});

on("MS2 a card answered twice at the same moment is answered once", async (r) => {
  await r.json(M + "permissions", { method: "POST", body: { set: { schedule: "ask" } } });
  steps(r, [say("", [call("schedule", { action: "add", name: "News", task: "Read the news.", every: "day", time: "09:00", time_zone: "UTC" }, "s1")]), say("ok")]);
  await r.send("gloopy-main", "Every day at nine, read the news"); const s = await r.until("gloopy-main"), id = s.project.pending && s.project.pending.id; assert.ok(id, JSON.stringify(s.events.slice(-3)));
  const yes = () => r.json(M + "approve", { method: "POST", body: { id, decision: "once" } }), got = await Promise.all([yes(), yes(), yes()]);
  assert.deepEqual(got.map((x) => x.status).sort(), [200, 409, 409]); assert.equal((await readSchedules(r.bucket, "u1")).items.length, 1);
  assert.equal(r.meta("gloopy-main").pending, null); assert.equal((await yes()).status, 409);
});

on("MS3 a card's answer turned back leaves the card open; what changed meanwhile stays", async (r) => {
  const m = r.meta("gloopy-main"); await r.bucket.put("coder/u1/gloopy-main/meta.json", JSON.stringify({ ...m, turn: 1, saved: 1, pending: { id: "si1", kind: "signin", site: "shop.example", code: true, at: Date.now() } }));
  await r.json(M + "signin", { method: "POST", body: { id: "si1", code: "!" } }); await sleep(20);
  const p = r.meta("gloopy-main").pending; assert.equal(p.id, "si1"); assert.equal(p.answering, undefined);
  assert.equal((await r.json(M + "signin", { method: "POST", body: { id: "si1", skip: true } })).ok, true); assert.equal(r.meta("gloopy-main").pending, null);
});

on("MS4 two windows saving to the Vault at once lose nothing, and a Vault that can't be opened is never written over", async (r) => {
  await Promise.all([1, 2, 3, 4].map((n) => saveLogin(r.env, r.bucket, "u1", { site: "s" + n + ".example", username: "me", password: "p" + n })));
  assert.equal((await readLogins(r.env, r.bucket, "u1")).length, 4);
  await Promise.all(["4242424242424242", "5555555555554444"].map((number) => saveCard(r.env, r.bucket, "u1", { number, month: 1, year: 2040 }))); assert.equal((await readCards(r.env, r.bucket, "u1")).length, 2);
  await Promise.all(["Ana", "Ben"].map((name) => saveContact(r.env, r.bucket, "u1", { name }))); assert.equal((await readContacts(r.env, r.bucket, "u1")).length, 2);
  const key = "coder/u1/gloopy/vault.json", was = r.bucket.m.get(key).text, other = { ...r.env, CODER_TOKEN_KEY: Buffer.alloc(32, 9).toString("base64") };
  await assert.rejects(saveLogin(other, r.bucket, "u1", { site: "new.example", username: "me", password: "x" })); assert.equal(r.bucket.m.get(key).text, was);
});

on("MS5 a schedule stopped while a call to a web address is starting stays stopped", async (r) => {
  await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1", { next: Date.now() + 9e6 })], day: "", runs: 0, log: [] });
  await addWebhook(r.bucket, "u1", "me@x.y", { id: HOOK, name: "New sale", task: "Write it down." });
  r.before = async (path) => { if (/\/turn$/.test(path)) await writeSchedules(r.bucket, "u1", "me@x.y", { ...(await readSchedules(r.bucket, "u1")), items: [] }); };
  const { handleCoder } = await import("../src/coder-routes.mjs"), res = await handleCoder(new Request("https://gofarther.dev/api/coder/gloopy-hook/" + HOOK, { method: "POST", headers: { authorization: "Bearer " + (await hookKey(r.env, HOOK)) }, body: '{"sale":1}' }), r.env, {}, r.deps);
  assert.equal(res.status, 200, await res.text()); const sd = await readSchedules(r.bucket, "u1"); assert.equal(sd.items.length, 0); assert.equal(sd.runs, 1); await r.until("gloopy-main");
});

on("MS6 every address of a Mate answers another account as if there were none, and gives nothing away", async (r) => {
  const made = (await r.json("gloopy/chats", { method: "POST", body: { name: "Rosa", job: "Private job words", look: { shape: "ufo" } } })).project; assert.ok(made.id);
  await saveLogin(r.env, r.bucket, "u1", { site: "private.example", username: "ana", password: "not-real" });
  await addWebhook(r.bucket, "u1", "me@x.y", { id: HOOK, name: "Private hook", task: "Private job words" });
  await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1", { id: "sprivate1234", name: "Private plan", next: Date.now() + 9e6 })], day: "", runs: 0, log: [] });
  await r.go("gloopy", { user: "u2" }); const before = JSON.stringify([...r.bucket.m].filter(([k]) => k.startsWith("coder/u1/")));
  const gets = ["", "/state?since=0", "/screen", "/schedules", "/permissions", "/rules", "/sites", "/options", "/pages", "/logins", "/cards", "/contacts", "/webhooks", "/files", "/signins", "/computer", "/secret", "/files/fabcabcabcabc", "/files/fabcabcabcabc/view"];
  const posts = [["/message", { text: "hi" }], ["/approve", { id: "x", decision: "once" }], ["/signin", { id: "x", skip: true }], ["/card", { id: "x", skip: true }], ["/handoff", { id: "x" }], ["/key", { id: "x", skip: true }], ["/screen", { take: true }], ["/schedules", { remove: "sprivate1234" }], ["/webhooks", { reveal: HOOK }], ["/webhooks", { remove: HOOK }], ["/permissions", { set: { buy: "deny" } }], ["/stop", {}], ["", { name: "Mine" }], ["/queue", { remove: "q1" }], ["/computer", { do: "reset" }]];
  // (Its own chat id: no such chat for them. The main one's address, which each account has: their own, empty.)
  for (const id of [made.id, "gloopy-main", "..%2Fu1%2F" + made.id, "u1%2F" + made.id]) {
    for (const [p, b] of [...gets.map((x) => [x]), ...posts]) {
      if (id === "gloopy-main" && b && /message|permissions|stop|computer|^$/.test(p)) continue;
      const res = await r.go("projects/" + id + p, { user: "u2", ...(b ? { method: "POST", body: b } : {}) }), text = await res.text(), at = id + p + " " + res.status + " " + text.slice(0, 200);
      assert.doesNotMatch(text, /[Pp]rivate|Rosa|"key":"gk_/, at); if (id !== "gloopy-main") assert.ok(res.status >= 400 && res.status < 500, at);
    }
    const del = id === "gloopy-main" ? null : await r.go("projects/" + id, { user: "u2", method: "DELETE" }); if (del) assert.ok(del.status >= 400 && del.status < 500, String(del.status));
  }
  for (const [p, o] of [["gloopy/chats/" + made.id, {}], ["gloopy/chats/" + made.id, { method: "POST", body: { name: "Mine" } }], ["gloopy/chats/" + made.id + "/memory", { method: "POST", body: { memory: "x" } }]]) assert.equal((await r.go(p, { user: "u2", ...o })).status, 404, p);
  assert.doesNotMatch(await (await r.go("gloopy/chats", { user: "u2" })).text(), /Rosa|[Pp]rivate/);
  assert.equal(JSON.stringify([...r.bucket.m].filter(([k]) => k.startsWith("coder/u1/"))), before, "nothing of the first account's changed");
});

on("MS7 an address that can't be read is not there, with no error; too much is refused in words", async (r) => {
  for (const p of ["gloopy-page/%E0%A4%A/pabcdefghij", "gloopy-view/%/fabcabcabcabc", "artifact/%/x", "gloopy-hook/%"]) { const res = await r.go(p); assert.ok(res.status >= 400 && res.status < 500, p + " " + res.status); }
  const { handleCoder } = await import("../src/coder-routes.mjs"); await addWebhook(r.bucket, "u1", "me@x.y", { id: HOOK, name: "New sale", task: "Write it down." });
  const hook = async (body, key) => (await handleCoder(new Request("https://gofarther.dev/api/coder/gloopy-hook/" + HOOK, { method: "POST", headers: key ? { authorization: "Bearer " + key } : {}, body }), r.env, {}, r.deps)).status, key = await hookKey(r.env, HOOK);
  assert.equal(await hook("{}", ""), 401); assert.equal(await hook("{}", key.slice(0, -1) + "x"), 401); assert.equal(await hook("x".repeat(70_000), key), 413);
  r.hold = (q) => (q.tools || []).length > 0; const got = []; for (let i = 0; i < 8; i++) got.push(await hook("{}", key)); assert.equal(got[0], 200); assert.deepEqual(got.slice(1), [202, 202, 202, 202, 202, 429, 429]);
  r.open(); await r.until("gloopy-main");
  assert.equal((await r.send("gloopy-main", "x".repeat(300_000))).status, 413);
});

on("MS8 two rows of the Permissions page changed at the same moment both hold", async (r) => {
  const set = (o) => r.json(M + "permissions", { method: "POST", body: { set: o } });
  await Promise.all([set({ buy: "deny" }), set({ send: "ask" }), set({ t_bash: "deny" }), set({ delete: "ask" })]);
  const p = (await r.json(M + "permissions")).permissions; assert.deepEqual([p.buy, p.send, p.t_bash, p.delete, p.book], ["deny", "ask", "deny", "ask", "ask"]);
});

test("MS9 a single key, or an address that does something when it is opened, is looked at like a click while a row is not on Always allow", async () => {
  for (const u of ["https://mail.example/unsubscribe?id=1", "https://shop.example/orders/12/cancel", "https://x.example/?action=delete"]) assert.equal(mayAct({ action: "open", url: u }), true, u);
  for (const u of ["https://shop.example/search?q=red+shoes", "https://news.example/2026/story", "https://pay-day.example/"]) assert.equal(mayAct({ action: "open", url: u }), false, u);
  assert.deepEqual(["Shift+3", "e", "Delete", "Escape", "PageDown", "Control+A"].map((key) => mayAct({ action: "press", key })), [true, true, true, false, false, false]);
  const go = async (act, permissions) => {
    const acted = [], page = { url: "https://mail.example/", host: "mail.example", frameHost: "mail.example", title: "Mail", element: null }; let i = 0, checks = 0;
    const browser = { describe: async () => page, act: async (a) => { acted.push(a); return { text: "Did: it\nPage: Mail\nAddress: https://mail.example/", shot: "", thumb: "" }; } };
    const out = await runCoder({ send: async (q) => ((q.tools || []).length ? [say("", [call("browser", act, "b1")]), say("ok")][Math.min(i++, 1)] : (checks++, say('{"decision":"ask","kind":"delete","why":"It deletes a mail."}'))), exec: async () => ({ code: 0, output: "" }), emit: () => {}, browser },
      { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions });
    return [acted.length, checks, !!out.approvalRequest];
  };
  for (const act of [{ action: "press", key: "Shift+3" }, { action: "open", url: "https://mail.example/delete?id=4" }]) {
    assert.deepEqual(await go(act, { delete: "deny" }), [0, 1, false]); assert.deepEqual(await go(act, { delete: "ask" }), [0, 1, true]); assert.deepEqual(await go(act, { buy: "allow", book: "allow", delete: "allow" }), [1, act.url ? 1 : 0, false], "all on Always allow: no question, and only an address that says it deletes is looked at (2026-12-27)");
  }
});

on("MS10 the first Mate cleared keeps its name, job and icon; a name changed while a message is being answered stays", async (r) => {
  const edit = (o) => r.json("gloopy/chats/gloopy-main", { method: "POST", body: o }); await edit({ name: "Sunny", job: "Cheer me up", look: { shape: "ufo" } });
  steps(r, [say("Hi.")]); r.hold = (q) => (q.tools || []).length > 0; await r.send("gloopy-main", "hello"); await r.gate(); await edit({ name: "Cloudy" }); r.open(); const s = await r.until("gloopy-main");
  assert.equal(s.project.name, "Cloudy"); assert.equal(r.meta("gloopy-main").name, "Cloudy"); assert.equal((await r.json("projects/gloopy-main", { method: "DELETE" })).ok, true);
  const m = r.meta("gloopy-main"); assert.deepEqual([m.name, m.job, m.look.shape, m.turn], ["Cloudy", "Cheer me up", "ufo", 0]); assert.equal(r.events("gloopy-main").length, 0);
});
