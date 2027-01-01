// ARCHIVE, "FINISHED" NEWS AND SEVERAL REPOSITORIES FOR CLOUD CHATS (2026-12-24): Coder's Worker with the real machine service behind it,
// real git repositories, a stand-in for GitHub and a model that is a list of answers. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renameSync } from "node:fs";
import { several } from "./fixtures/cloud-several.mjs";
import { say, run, put, sleep } from "./fixtures/cloud-rig.mjs";
import { chatScope, ARCHIVED_SAID, REPO_ADD_BUSY, REPO_REMOVE_BUSY, extraFor, withRepo, withoutRepo, extraWork, unpushedIn, repoOf, safetyPushDue } from "../src/coder-routes.mjs";
import { extraRepos, extraDir } from "../container/server.mjs";
import { runStatus } from "../src/coder-schedules.mjs";
import { fakeDevice } from "./fixtures/push-device.mjs";

const going = (f, o) => async () => { const r = await several(o); try { await f(r, r.g); } finally { r.stop(); } };
const post = (body) => ({ method: "POST", body });
// (Commands are allowed beforehand, as with "don't ask again": what is tried here is not the asking.)
const may = (r, id) => put(r, "coder/u1/rules/" + chatScope(r.meta(id)).replace("/", "__") + ".json", { allow: ["Bash", "Edit"] });
const scratch = async (r) => { const id = await r.scratch(); await may(r, id); return id; };
const start = async (r, body) => { const x = await r.json("projects", post(body)); assert.equal(x.status, 200, JSON.stringify(x)); await may(r, x.project.id); return x.project.id; };
const arch = (r, id, archived = true) => r.json("projects/" + id + "/archive", post({ archived }));
// A model that runs `cmds` one after another, then says `end`.
const does = (r, cmds, end = "Done.", id = "") => { let n = 0; r.answer = () => (n < cmds.length ? run(cmds[n++].replaceAll("ID", id)) : say(end)); };
const turn = async (r, id, cmds, end) => { does(r, cmds, end, id); const s = await r.send(id, "go"); assert.equal(s.status, 200, JSON.stringify(s)); await r.until(id); };

test("archive: a working chat is stopped first, its files stay, no message goes in until it is unarchived, then it goes on", going(async (r) => {
  const id = await scratch(r);
  await turn(r, id, ["echo kept > a.txt"]);
  r.hold = () => true; await r.send(id, "a long one"); await r.gate(1);
  const a = await arch(r, id); assert.equal(a.status, 200); assert.ok(a.project.archived); assert.notEqual(a.project.status, "running");
  r.open(); await sleep(100);
  assert.notEqual(r.meta(id).status, "running"); assert.ok(r.meta(id).archived, "the stop's own save keeps the mark");
  const no = await r.send(id, "hello"); assert.deepEqual([no.status, no.error, no.archived], [409, ARCHIVED_SAID, true]);
  assert.equal((await r.json("projects/" + id)).status, 200, "it can still be read");
  assert.ok((await arch(r, id, false)).project.archived === undefined);
  await turn(r, id, ["cat a.txt"], "It is there."); assert.match(JSON.stringify(r.seen.at(-1).messages), /kept/); assert.match(JSON.stringify(r.events(id)), /It is there/);
}));

test("archive: only the owner's own chat; a chat's own timers and tasks that fire into it are left out while it is archived", going(async (r) => {
  const id = await scratch(r);
  assert.equal((await r.json("projects/" + id + "/archive", { ...post({ archived: true }), user: "u2" })).status, 404);
  assert.equal(r.meta(id).archived, undefined);
  await arch(r, id);
  const row = { at: Date.now(), result: "ok", chat: id }; assert.equal((await runStatus(r.bucket, "u1", row)).status, "CANCELLED");
  await arch(r, id, false); assert.equal((await runStatus(r.bucket, "u1", row)).status, "SUCCEEDED");
}));

test("notifications: every finish, question and stop is pushed when the chat is not looked at, never when it is; the list the desktop app reads has the same", going(async (r) => {
  const dev = await fakeDevice(); await r.json("push/subscribe", post(dev.sub));
  const told = async () => { for (let i = 0; i < 50 && !r.pushed.length; i++) await sleep(20); await sleep(60); return Promise.all(r.pushed.splice(0).map((x) => dev.open(x.body))); };
  const id = await scratch(r);
  await turn(r, id, [], "All set.");
  const end = await told(); assert.equal(end.length, 1, "a short turn too"); assert.match(end[0].title, /^Coder finished · /); assert.equal(end[0].body, "All set."); assert.equal(end[0].url, "/?chat=" + id);
  let n = await r.json("push/news"); assert.equal(n.news.at(-1).what, "end"); assert.equal(n.news.at(-1).id, id); assert.deepEqual(n.asks, []);
  assert.deepEqual((await r.json("push/news", { user: "u2" })).news, [], "nobody else's");
  // Looked at: nothing. The page left it: the next one is told.
  does(r, [], "Again."); r.hold = () => true; await r.send(id, "more"); await r.gate(1); await r.json("projects/" + id + "/state?since=0&seen=1"); r.open(); await r.until(id); await sleep(150);
  assert.equal(r.pushed.length, 0, "the person is looking at it");
  does(r, [], "Third."); r.hold = () => true; await r.send(id, "more"); await r.gate(1); await r.json("projects/" + id + "/state?since=0&seen=1"); assert.equal((await r.json("push/away", post({ id }))).status, 200); r.open(); await r.until(id);
  assert.deepEqual((await told()).map((x) => x.body), ["Third."]);
  // The switch off: nothing on the phone.
  await r.json("push/settings", post({ decides: false })); await turn(r, id, [], "Quiet."); await sleep(150); assert.equal(r.pushed.length, 0);
}));

test("notifications: a chat waiting for permission is in the list of chats that wait until it is answered, and gone when it is deleted", going(async (r) => {
  const id = await r.scratch(); await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), mode: "default" });
  let n = 0; r.answer = () => (n++ > 0 ? say("ok") : run("curl -s https://example.com/x -o out"));
  await r.send(id, "get it");
  let news; for (let i = 0; i < 300; i++) { news = await r.json("push/news"); if (news.asks.length) break; await sleep(20); }
  assert.deepEqual(news.asks, [id]); assert.equal(news.news.at(-1).what, "ask"); assert.match(news.news.at(-1).title, /needs your OK/);
  const del = await r.json("projects/" + id, { method: "DELETE" }); assert.equal(del.status, 200, JSON.stringify(del));
  const after = await r.json("push/news"); assert.deepEqual(after.asks, []); assert.ok(!after.news.some((x) => x.id === id));
}));

test("several repositories: picked at the start with a branch each; each has its own branch, its own changes and its own pull request", going(async (r, g) => {
  for (const [repos, why] of [[[{ repo: "ana/nope" }], 404], [[{ repo: "ana/web", base: "nope" }], 404], [["a", "b", "c", "d"].map((x) => ({ repo: "ana/" + x })), 404]]) assert.equal((await r.json("projects", post({ repo: "ana/shop", repos }))).status, why);
  assert.equal(r.keys("/meta.json").length, 0, "no chat was made of a wrong pick");
  const id = await start(r, { repo: "ana/shop", repos: [{ repo: "ana/web", base: "next" }, { repo: "ana/api" }, { repo: "ana/web" }, { repo: "ana/shop" }] }), br = "coder/" + id;
  assert.deepEqual(r.meta(id).repos, [{ repo: "ana/web", base: "next" }, { repo: "ana/api", base: "trunk" }]);
  await turn(r, id, ["ls ../ID-x1", "echo web >> ../ID-x1/README.md", "echo shop >> a.txt"]);
  assert.match(JSON.stringify(r.seen[0].messages), /ana\/web in .*-x1 \(from next\)/); assert.match(JSON.stringify(r.seen[1].messages), /next\.txt/, "from the branch that was picked");
  // Each one's work went to its own branch on its own repository; the changes of each are its own.
  const ch = async (repo, q = "") => (await r.json("projects/" + id + "/changes?" + q + (repo ? "&repo=" + encodeURIComponent(repo) : ""))).files.map((f) => f.path);
  assert.deepEqual([await ch(""), await ch("ana/web"), await ch("ana/api")], [["a.txt"], ["README.md"], []]);
  assert.deepEqual([g.has("ana/shop", br), g.has("ana/web", br), g.has("ana/api", br)], [true, true, false]); assert.match(JSON.stringify(r.events(id)), /Pushed to the branch [^"]* in ana\/web/);
  assert.equal((await r.json("projects/" + id + "/changes?repo=bob%2Ftools")).status, 404);
  assert.deepEqual((await r.json("projects/" + id + "/branches?all=1&repo=ana%2Fapi")).branches.sort(), ["next", "trunk"]);
  // Its own pull request, into the branch it came from; the first one's is another.
  const pr = await r.json("projects/" + id + "/pr", post({ repo: "ana/web", draft: true })); assert.equal(pr.status, 200, JSON.stringify(pr));
  assert.deepEqual(g.made.map((x) => [x.repo, x.head, x.base, x.draft]), [["ana/web", br, "next", true]]); assert.match(g.show("ana/web", br, "README.md"), /web\nweb/);
  assert.equal(r.meta(id).prs["ana/web"].number, pr.number); assert.equal(r.meta(id).pr, null);
  assert.equal((await r.json("projects/" + id + "/pr?repo=ana%2Fweb")).pr.number, pr.number);
  assert.equal((await r.json("projects/" + id + "/pr", post({ repo: "ana/api" }))).status, 400, "nothing changed there");
    const main = await r.json("projects/" + id + "/pr", post({})); assert.equal(main.status, 200); assert.equal(g.made[1].repo, "ana/shop"); assert.equal(g.made[1].base, "main");
}));

test("several repositories: added to and taken out of a chat that is going; its branch stays on GitHub; the others keep their folders", going(async (r, g) => {
  const id = await start(r, { repo: "ana/shop" }), br = "coder/" + id, repos = (method, repo, base) => r.json("projects/" + id + "/repos" + (method === "DELETE" ? "?repo=" + encodeURIComponent(repo) : ""), method === "DELETE" ? { method } : post({ repo, base }));
  await turn(r, id, []);
  assert.match((await repos("POST", "ana/web", "nope")).error, /no branch named nope/);
  const a = await repos("POST", "ana/web", "next"); assert.equal(a.status, 200); assert.match(JSON.stringify(a.events), /Added ana\/web \(from next\)/);
  await repos("POST", "ana/api"); assert.equal((await repos("POST", "ana/api")).status, 400, "not twice");
  const ro = await repos("POST", "bob/tools"); assert.equal(ro.project.repos[2].readOnly, true); assert.equal((await repos("POST", "ana/none")).status, 400, "three at most");
  await turn(r, id, ["echo w > ../ID-x1/w.txt", "echo a > ../ID-x2/a.txt"]);
  // Not in the middle of a turn, and never the first one.
  r.hold = () => true; await r.send(id, "work"); await r.gate(1); assert.deepEqual([(await repos("DELETE", "ana/web")).error, (await repos("POST", "ana/x")).error], [REPO_REMOVE_BUSY, REPO_ADD_BUSY]); r.answer = () => say("ok"); r.open(); await r.until(id);
  assert.equal((await repos("DELETE", "ana/shop")).status, 409);
  const out = await repos("DELETE", "ana/web"); assert.equal(out.status, 200, JSON.stringify(out)); assert.deepEqual(out.project.repos.map((x) => x.repo), ["ana/api", "bob/tools"]);
  assert.equal(g.show("ana/web", br, "w.txt"), "w", "its work is on GitHub"); assert.match(JSON.stringify(out.events), /Its branch .* stays on GitHub/);
  // The next message: api's folder is still its own, web's is not worked on; web back finds its work.
  await turn(r, id, ["cat ../ID-x2/a.txt", "echo b > ../ID-x2/b.txt"]); assert.match(JSON.stringify(r.seen.at(-1).messages), /ana\/api in .*-x2/); assert.doesNotMatch(JSON.stringify(r.seen.at(-1).messages[0]), /ana\/web in/);
  await repos("POST", "ana/web", "next"); assert.equal(repoOf(r.meta(id), "ana/web").slot, 1); await turn(r, id, ["cat ../ID-x1/w.txt"]); assert.match(JSON.stringify(r.seen.at(-1).messages), /ana\/web in .*-x1/);
}));

test("several repositories: work GitHub could not take stays counted, is shown from the machine, and is never lost by taking the repository out or deleting the chat", going(async (r, g) => {
  const id = await start(r, { repo: "ana/shop", repos: [{ repo: "ana/web" }] }), br = "coder/" + id, away = (on) => (on ? renameSync(g.bareOf("ana/web"), g.bareOf("ana/web") + ".away") : renameSync(g.bareOf("ana/web") + ".away", g.bareOf("ana/web")));
  await turn(r, id, []); away(true); await turn(r, id, ["echo w > ../ID-x1/w.txt"]);
  assert.match(JSON.stringify(r.events(id)), /Not sent to GitHub in ana\/web/); assert.deepEqual(r.meta(id).repoWork["ana/web"], { unpushed: 1, pushed: false }); assert.equal(unpushedIn(r.meta(id)), 1);
  assert.deepEqual((await r.json("projects/" + id + "/changes?repo=ana%2Fweb")).files.map((f) => f.path), ["w.txt"], "from the machine");
  const out = () => r.json("projects/" + id + "/repos?repo=ana%2Fweb", { method: "DELETE" });
  const no = await out(); assert.equal(no.status, 409); assert.match(no.error, /ana\/web has work that is not on GitHub yet.*It stays in the chat/); assert.equal(r.meta(id).repos.length, 1);
  const del = await r.json("projects/" + id, { method: "DELETE" }); assert.deepEqual([del.status, del.unpushed], [409, 1]);
  away(false); assert.equal((await r.json("projects/" + id + "/pr", post({ repo: "ana/web" }))).status, 200, "pushed first"); assert.equal(g.show("ana/web", br, "w.txt"), "w"); assert.equal(unpushedIn(r.meta(id)), 0);
  assert.equal((await out()).status, 200); assert.equal((await r.json("projects/" + id, { method: "DELETE" })).status, 200);
}));

test("several repositories: folders and counts, on their own", () => {
  const m0 = { repo: "a/a", base: "main", branch: "b", repos: [{ repo: "a/x", base: "main" }, { repo: "a/y", base: "main" }] };
  assert.deepEqual(extraFor(m0), [{ repo: "a/x", base: "main", branch: "b" }, { repo: "a/y", base: "main", branch: "b" }], "an older chat's: by place, as before");
  const m1 = withoutRepo(m0, "a/x"); assert.deepEqual(m1.repos, [{ repo: "a/y", base: "main", slot: 2 }]); assert.deepEqual(m1.repoSlots, { "a/x": 1, "a/y": 2 });
  const m2 = withRepo(m1, { repo: "a/z", base: "main" }); assert.equal(m2.repos[1].slot, 3, "never another one's folder"); assert.equal(repoOf(withRepo(m1, { repo: "a/x", base: "main" }), "a/x").slot, 1);
  let m = m0; for (let i = 0; i < 7; i++) m = withRepo(withoutRepo(m, "a/n" + (i - 1)), { repo: "a/n" + i, base: "main" }); assert.equal(withRepo(m, { repo: "a/last", base: "main" }), null);
  assert.deepEqual(extraRepos({ extra: extraFor(m1) }).map((x, i) => extraDir("/r", "p", x, i)), ["/r/p-x2"]); assert.equal(extraRepos({ extra: [{ ...extraFor(m1)[0], slot: "../x" }] })[0].slot, undefined);
  const w = extraWork(m0, [{ repo: "a/x", ok: true, local: true, unpushed: 5 }, { repo: "a/y", ok: false, changed: true }]); assert.deepEqual(w.repoWork, { "a/x": { unpushed: 5, pushed: false }, "a/y": { unpushed: 1, pushed: false } });
  assert.equal(unpushedIn({ ...m0, ...w }), 6); assert.equal(safetyPushDue({ ...m0, ...w, unpushedSince: 1 }), true);
});
