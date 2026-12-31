// WHAT A TEAM'S TASKS AND ALERTS TELL REACHES THE PERSON'S DEVICES (2026-12-31; src/coder-push.mjs deviceHomes): Settings says "On for this computer" in
// Personal and in the team alike, so a device turned on in one is told of both, once, and what is pressed opens in the place it is about.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { world } from "./team-fakes.mjs";
import { fakeDevice } from "./fixtures/push-device.mjs";
import { notifyOwner, readPush } from "../src/coder-push.mjs";

const CHAT = "night-abcd2345", SAY = { kind: "decides", title: "Coder · Night", body: "Done.", chat: CHAT };
const run = (name, f) => test(name, async () => { const w = world(); try { await f(w); } finally { w.end(); } });
const device = async (n) => { const d = await fakeDevice("https://fcm.googleapis.com/fcm/send/" + n); return { n, ...d }; };
/** Ana's team with Leo in it; `tell(uid)`: what each device shows of one notification to that place, by its name. */
async function two(w) {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), in1 = await w.join(t, ana, leo, { agree: "admin" }), all = {}, tags = [];
  const on = async (p, d, team) => { all[d.n] = d; const r = await p.post("/push/subscribe", d.sub, team ? { team: t.id } : {}); assert.equal(r.status, 200); return r.d.devices; };
  const tell = async (uid, say = SAY, gone = []) => { const got = []; const r = await notifyOwner(w.env, uid, say, { fetchFn: async (u, q) => { const n = String(u).split("/").pop(); if (gone.includes(n)) return new Response("", { status: 410 }); const m = await all[n].open(q.body); tags.push(m.tag); got.push([n, m.url]); return new Response("", { status: 201 }); } }); assert.equal(r.sent || 0, got.length); return got.sort(); };
  return { ana, leo, t, place: in1.place, o: { team: t.id }, on, tell, tags };
}
const has = async (w, uid) => (await readPush(w.env, w.bucket, uid)).subs.map((s) => s.endpoint.split("/").pop());

run("NP1 turned on in Personal, or in the team: told of both places' work, each device once, never anybody else's", async (w) => {
  const x = await two(w), team = "/?chat=" + CHAT + "&at=" + x.place + "&by=" + x.leo.id, own = "/?chat=" + CHAT + "&at=" + x.leo.id, laptop = await device("laptop"), phone = await device("phone");
  await x.on(x.ana, await device("hers")); assert.equal(await x.on(x.leo, laptop), 1);
  assert.deepEqual(await x.tell(x.place), [["laptop", team]], "a team's task, the laptop turned on in Personal");
  await x.on(x.leo, laptop, true); assert.equal(await x.on(x.leo, phone, true), 2, "Settings counts a device once");
  assert.deepEqual(await x.tell(x.place), [["laptop", team], ["phone", team]]); assert.deepEqual(await x.tell(x.leo.id), [["laptop", own], ["phone", own]]);
  for (const o of [{}, x.o]) { assert.equal((await x.leo.get("/push", o)).d.devices, 2); assert.equal((await x.leo.get("/schedules", o)).d.devices.count, 2, "the Schedule page doesn't say that none of their devices gets notifications"); }
  assert.deepEqual(await x.tell(x.t.place), [["hers", "/?chat=" + CHAT + "&at=" + x.t.place + "&by=" + x.ana.id]]);
  // (The first Mate's chat has one name in both places: one's notification doesn't take the other's off the screen.)
  x.tags.length = 0; for (const at of [x.leo.id, x.place]) await x.tell(at, { ...SAY, chat: "gloopy-main" }); assert.deepEqual(x.tags, ["gloopy-main", "gloopy-main", "gloopy-main-" + x.t.id, "gloopy-main-" + x.t.id]);
  // A Mate's chat has its own address, and what is about no chat opens the place all the same.
  assert.match((await x.tell(x.place, { ...SAY, chat: "gloopy-main" }))[0][1], new RegExp("^/gloopy\\?chat=gloopy-main&at=" + x.place)); assert.equal((await x.tell(x.place, { ...SAY, chat: "" }))[0][1], "/?at=" + x.place + "&by=" + x.leo.id);
});
run("NP2 the switches are each place's own; off for a device is off in both; one the service says is gone is forgotten where it was", async (w) => {
  const x = await two(w); await x.on(x.leo, await device("laptop")); await x.on(x.leo, await device("phone"), true); await x.on(x.leo, await device("old"));
  await x.leo.post("/push/settings", { decides: false }, x.o); assert.deepEqual(await x.tell(x.place), []); assert.equal((await x.tell(x.leo.id)).length, 3); await x.leo.post("/push/settings", { decides: true }, x.o);
  await x.tell(x.place, SAY, ["old"]); assert.deepEqual([await has(w, x.leo.id), await has(w, x.place)], [["laptop", "phone"], []]);
  const r = await x.leo.post("/push/unsubscribe", { endpoint: "https://fcm.googleapis.com/fcm/send/laptop" }, x.o); assert.equal(r.d.devices, 1); assert.deepEqual(await x.tell(x.leo.id).then((l) => l.map((y) => y[0])), ["phone"]);
});
run("NP3 out of the team: Personal is told on every device, one turned on in the team too, with a plain address", async (w) => {
  const x = await two(w); await x.on(x.leo, await device("laptop")); await x.on(x.leo, await device("phone"), true);
  assert.equal((await x.ana.post("/team/" + x.t.id + "/remove", { uid: x.leo.id })).status, 200);
  assert.deepEqual(await x.tell(x.leo.id), [["laptop", "/?chat=" + CHAT], ["phone", "/?chat=" + CHAT]], "Settings still says On there: it was silent");
  const max = w.as("max"), d = await device("max"); assert.equal((await max.post("/push/subscribe", d.sub)).status, 200); let url = ""; await notifyOwner(w.env, max.id, SAY, { fetchFn: async (u, q) => { url = (await d.open(q.body)).url; return new Response("", { status: 201 }); } }); assert.equal(url, "/?chat=" + CHAT, "nobody in a team: as ever");
});

/** public/auth.js as a tab runs it, opened at `path` in `place`; → where the tab is after that, and its address. */
function tab(path, { me, place = null }) {
  let address = path;
  const store = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } });
  const local = store(new Map()), session = store(new Map(place ? [["gf_in_team", JSON.stringify(place)]] : [])), src = readFileSync(new URL("../public/auth.js", import.meta.url), "utf8"), key = /const SESSION_KEY = '([^']+)'/.exec(src)[1];
  local.setItem(key, JSON.stringify({ access_token: "a.b.c", refresh_token: "r", proof: "p", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: me, email: "leo@shop.test" } }));
  const window = { addEventListener() {} }, location = { href: "https://gofarther.dev" + path, pathname: path.split("?")[0], reload() {} };
  vm.runInContext(src, vm.createContext({ window, localStorage: local, sessionStorage: session, navigator: {}, location, history: { replaceState: (a, b, to) => { address = to; } }, URL, URLSearchParams, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, atob, btoa, fetch: async () => new Response("{}"), console }));
  return Object.assign(JSON.parse(session.getItem("gf_in_team") || "null") || { id: "" }, { address });
}
test("NP4 pressed, the notification's chat opens in the place it is about, whichever the tab was in; somebody else's moves nobody", () => {
  const me = "6c656f78-7878-4aaa-8aaa-6c656f787878", at = "0a1b2c3d-4e5f-8abc-9abc-0123456789ab", there = { id: "0a1b2c3d4e5f", uid: at, person: me }, chat = "?chat=" + CHAT, team = "&at=" + at + "&by=" + me, is = (path, o, id, address) => { const r = tab(path, { me, ...o }); assert.deepEqual([r.id, r.address], [id, address], path); };
  // (The place is said once: kept in the address, it would bring the tab back at its next load.)
  is("/" + chat + team, {}, there.id, "/" + chat); is("/gloopy?chat=gloopy-main" + team, {}, there.id, "/gloopy?chat=gloopy-main"); is("/?" + team.slice(1), {}, there.id, "/");
  is("/" + chat + team, { place: there }, there.id, "/" + chat); is("/" + chat + "&at=" + me, { place: there }, "", "/" + chat);
  is("/" + chat, { place: there }, there.id, "/" + chat); is("/" + chat + "&at=" + at + "&by=somebody", {}, "", "/"); is("/" + chat + "&at=somebody", { place: there }, there.id, "/");
  // A connector's sign-in keeps its whole address, for the page that says how it went; signed out, it waits for the sign-in.
  is("/?connector=connected" + team, {}, there.id, "/?connector=connected" + team); is("/" + chat + team, { me: "" }, "", "/" + chat + team);
});
