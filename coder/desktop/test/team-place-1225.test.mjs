// PERSONAL OR A TEAM IN THE DESKTOP APP (2026-12-25; account.js setPlace): the whole app goes to one place. What it keeps for "the
// account" is that place's, every call names the team, and it is forgotten with the sign-in. A stand-in server, no network.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeAccount } = require("../account.js");
const ID = "a1b2c3d4e5f6", PLACE = "a1b2c3d4-e5f6-8aaa-8aaa-aaaaaaaaaaaa";
const tok = (sid) => "h." + Buffer.from(JSON.stringify({ session_id: sid })).toString("base64url") + ".s";
const seal = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString("utf8") };
function world() {
  const w = { teams: [{ id: ID, place: PLACE }], seen: [], kinds: [], n: 0, answer: null, file: join(fs.mkdtempSync(join(tmpdir(), "place-")), "account.bin") };
  const sess = (id) => ({ ok: true, session: { access_token: tok(id + w.n++), refresh_token: "r", expires_at: Date.now() + 3600e3, user: { id, email: id + "@test.dev" } }, proof: "p-" + id }); let who = "ana";
  w.open = () => makeAccount({ server: "https://s.test", file: w.file, fs, safeStorage: seal, onChange: (k) => w.kinds.push(k), fetchFn: async (u, o) => {
    const path = new URL(u).pathname, body = o.body ? JSON.parse(o.body) : {}; w.seen.push([path, o.headers["x-coder-proof"] || ""]);
    const own = w.answer && await w.answer(path); if (own) return new Response(JSON.stringify(own[1]), { status: own[0] });
    if (path === "/api/auth/verify") who = body.email.split("@")[0];
    const j = path === "/api/auth/signin" ? { ok: true, ticket: "t" } : path === "/api/auth/verify" || path === "/api/auth/refresh" ? sess(who) : path === "/api/auth/mfa/status" ? { needed: false } : path === "/api/coder/team" ? { ok: true, teams: w.teams } : { ok: true };
    return new Response(JSON.stringify(j));
  } });
  w.signIn = async (a, id) => { await a.sendCode(id + "@test.dev"); assert.ok((await a.verify("123456")).ok); };
  return w;
}

test("the app goes to a team and back: whose things it keeps, and what each call says", async () => {
  const w = world(), a = w.open(); await w.signIn(a, "ana");
  assert.equal(a.pageSession().user.id, "ana"); assert.equal(a.pageSession().place, undefined);
  assert.deepEqual(await a.setPlace(ID), { ok: true }); assert.equal(w.kinds.at(-1), "place");
  assert.deepEqual([a.pageSession().user.id, a.pageSession().proof, a.pageSession().place], [PLACE, "p-ana~" + ID, { id: ID, uid: PLACE, person: "ana" }]);
  assert.equal(w.seen.find(([p]) => p === "/api/coder/team")[1], "p-ana", "their teams are asked for as themselves");
  await a.call("/api/coder/settings", {}); assert.equal(w.seen.at(-1)[1], "p-ana~" + ID);
  await a.call("/api/auth/mfa/status", {}); assert.equal(w.seen.at(-1)[1], "p-ana", "signing in is the person's, not the team's");
  await a.refresh(a.pageSession().access_token); assert.equal(a.pageSession().user.id, PLACE, "a renewed sign-in stays in the team");
  assert.equal(w.open().pageSession().user.id, PLACE, "and so does the app opened again");
  assert.deepEqual(await a.setPlace(""), { ok: true }); assert.equal(a.pageSession().user.id, "ana"); await a.call("/api/coder/settings", {}); assert.equal(w.seen.at(-1)[1], "p-ana");
});
test("a team that isn't theirs, a place that is a sign-in's own id, a server that can't be reached: the app stays where it is", async () => {
  const w = world(), a = w.open(); await w.signIn(a, "ana");
  assert.match((await a.setPlace("000000000000")).error, /not in this team/);
  w.teams = [{ id: ID, place: "ana" }]; assert.match((await a.setPlace(ID)).error, /not in this team/); w.teams = [{ id: ID, place: "../../x" }]; assert.match((await a.setPlace(ID)).error, /not in this team/);
  w.answer = () => { throw new Error("down"); }; assert.ok((await a.setPlace(ID)).error); assert.equal(a.pageSession().user.id, "ana");
  assert.deepEqual(w.kinds.filter((k) => k === "place"), []);
});
test("signed out, or somebody else signed in: the team is forgotten", async () => {
  const w = world(), a = w.open(); await w.signIn(a, "ana"); await a.setPlace(ID); await a.signOut(); assert.equal(a.pageSession(), null); assert.ok((await a.setPlace(ID)).error);
  await w.signIn(a, "ben"); assert.equal(a.pageSession().user.id, "ben"); assert.equal(a.pageSession().place, undefined);
  await w.signIn(a, "ana"); assert.equal(a.pageSession().user.id, "ana");
});
test("a call begun in one place is never tried again in the other", async () => {
  const w = world(), a = w.open(); await w.signIn(a, "ana"); await a.setPlace(ID);
  let go; const held = new Promise((r) => { go = r; }); w.answer = async (p) => (p === "/api/coder/save" ? (await held, [401, { error: "sign in first" }]) : null);
  const c = a.call("/api/coder/save", {}); await new Promise((r) => setTimeout(r, 20)); await a.setPlace(""); go();
  assert.ok((await c).error); assert.deepEqual(w.seen.filter(([p]) => p === "/api/coder/save").map((x) => x[1]), ["p-ana~" + ID]);
});
test("jobs working on this computer: counted only for a real move to a place that is theirs, and then nothing changes until they may stop", async () => {
  const w = world(), a = w.open(); await w.signIn(a, "ana"); let asked = 0, n = 2; const jobs = async () => { asked++; return n; }, moves = () => w.kinds.filter((k) => k === "place").length;
  assert.ok((await a.setPlace("000000000000", jobs)).error); assert.equal((await a.setPlace("", jobs)).ok, true); assert.equal(asked, 0); const m = moves();
  assert.deepEqual(await a.setPlace(ID, jobs), { ask: 2 }); assert.deepEqual([a.pageSession().user.id, asked, moves()], ["ana", 1, m]);
  n = 0; assert.deepEqual(await a.setPlace(ID, jobs), { ok: true }); n = 1; assert.deepEqual(await a.setPlace(ID, jobs), { ok: true }); assert.equal(asked, 2, "already there");
  assert.deepEqual(await a.setPlace("", jobs), { ask: 1 }); assert.equal(a.pageSession().user.id, PLACE); assert.deepEqual(await a.setPlace(""), { ok: true }); assert.equal(a.pageSession().user.id, "ana");
  assert.ok((await a.setPlace(ID, async () => { await a.signOut(); return 0; })).error, "signed out while they were counted"); assert.equal(a.pageSession(), null);
});
test("Mate's folder on this computer is each place's own, and an account's from before keeps its folder", () => {
  const { makeGloopyHome } = require("../gloopy-home.js"), top = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mate-"))), docs = join(top, "Documents"); fs.mkdirSync(docs);
  const at = (id, place, file = id) => makeGloopyHome({ file: join(top, file + ".json"), home: top, documents: () => docs, owner: () => (id ? { id, place } : null) });
  const old = at("", false, "ana").ensure(); fs.writeFileSync(join(old, "private.txt"), "x"); // (made before the mark said whose)
  const team = at("place1", true).ensure(); assert.notEqual(team, old, "a team never gets a folder that may be somebody's own"); assert.deepEqual(fs.readdirSync(team), [".gloopy-folder"]);
  assert.equal(at("ana", false).ensure(), old); const ben = at("ben", false).ensure(); assert.ok(ben !== old && ben !== team, "another account on this computer, too");
  for (const [id, place, f] of [["ana", false, old], ["place1", true, team], ["ben", false, ben]]) { assert.equal(at(id, place).ensure(), f); fs.rmSync(join(top, id + ".json")); assert.equal(at(id, place).ensure(), f, "found again by its mark"); }
  assert.equal(at("ana", false).is(team), false);
});
