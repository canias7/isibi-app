// AUTO-FIX FOR EACH PULL REQUEST OF A CLOUD CHAT (2026-12-24): its first repository's and each added one's have a switch, three
// tries and news of their own; asked for in the chat for any existing pull request. Coder's Worker with the real machine service
// behind it, real git repositories, a stand-in for GitHub and a model that is a list of answers. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { several } from "./fixtures/cloud-several.mjs";
import { say, run, put } from "./fixtures/cloud-rig.mjs";
import { extraFor, handleCoder, autofixFor } from "../src/coder-routes.mjs";
import { autofixLooks } from "../src/coder-ghcloud.mjs";
import { extrasNote } from "../container/server.mjs";

const going = (f, o) => async () => { const r = await several(o); try { await f(r, r.g); } finally { r.stop(); } };
const post = (body) => ({ method: "POST", body });
const may = (r) => put(r, "coder/u1/rules/ana__shop.json", { allow: ["Bash", "Edit", "mcp__github__auto_fix", "mcp__github__reply_review"] });
const start = async (r, body) => { const x = await r.json("projects", post(body)); assert.equal(x.status, 200, JSON.stringify(x)); await may(r); return x.project.id; };
const use = (name, args) => say("", [{ id: "c" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: JSON.stringify(args) } }]);
const does = (r, steps, end = "Done.") => { let n = 0; r.answer = () => (n < steps.length ? (typeof steps[n] === "string" ? run(steps[n++]) : steps[n++]) : say(end)); };
const turn = async (r, id, steps, end) => { does(r, steps.map((x) => (typeof x === "string" ? x.replaceAll("ID", id) : x)), end); const s = await r.send(id, "go"); assert.equal(s.status, 200, JSON.stringify(s)); await r.until(id); };
const settle = async (r) => { await r.tick(); await r.settle(); await r.tick(); };
const fix = (r, id, repo, on = true) => r.json("projects/" + id + "/autofix", post({ on, ...(repo ? { repo } : {}) }));
const text = (m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content));
/** The turns Auto-fix started, as the newest request to the model has them. */
const asked = (r) => ((r.seen.at(-1) || { messages: [] }).messages).filter((m) => m.role === "user").map(text).filter((x) => /AUTO-FIX for pull request/.test(x));
const watches = (r) => r.keys("coder/autofix-watch/").map((k) => r.bucket.read(k)).map((w) => w.repo + "#" + w.pr).sort();
const said = (r, id) => JSON.stringify(r.events(id));
const looks = (r) => autofixLooks(r.env, { lookNow: true, appJwtFn: async () => "jwt", cloud: { allowed: () => true, status: async () => ({}) }, allowed: () => true, fetchFn: r.deps.fetchFn, installToken: r.deps.installToken, coder: (q, who) => handleCoder(q, r.env, {}, { ...r.deps, authUser: async () => who }) });
/** A chat on shop, web and the read-only tools, with a pull request in shop (#20) and in web (#21). */
const both = async (r) => {
  const id = await start(r, { repo: "ana/shop", repos: [{ repo: "ana/web" }, { repo: "bob/tools" }] });
  await turn(r, id, ["echo s > s.txt", "echo w > ../ID-x1/w.txt"]);
  for (const repo of ["ana/shop", "ana/web"]) assert.equal((await r.json("projects/" + id + "/pr", post({ repo }))).status, 200, repo);
  r.seen.length = 0; return id;
};

test("each pull request has its own switch, its own tries and only its own news; the fix is made and pushed in its repository", going(async (r, g) => {
  const id = await both(r), br = "coder/" + id;
  const on = await fix(r, id, "ana/web"); assert.equal(on.status, 200, JSON.stringify(on));
  assert.deepEqual([on.project.fixes, on.project.autofix], [{ "ana/web": { on: true, tries: 0 } }, undefined]); assert.deepEqual(watches(r), ["ana/web#21"]);
  // The first one's is off: its failure starts nothing.
  await g.fails("ana/shop", 20); await settle(r); assert.equal(r.seen.length, 0);
  for (let i = 1; i <= 3; i++) {
    does(r, ["echo " + i + " > ../" + id + "-x1/fixed.txt"], "Fixed.");
    await g.fails("ana/web", 21, "tests", 600 + i); await settle(r);
    assert.equal(asked(r).length, i, "try " + i); assert.equal(g.show("ana/web", br, "fixed.txt"), String(i));
    assert.deepEqual([r.meta(id).fixes["ana/web"].tries, r.meta(id).autofixTries], [i, 0]);
  }
  assert.match(asked(r)[0], new RegExp("AUTO-FIX for pull request #21 in ana/web, on " + br + "\\. It is one of this chat's other repositories: work in ana/web's own folder")); assert.match(asked(r)[0], /tests broke in ana\/web/);
  assert.ok(!g.has("ana/shop", "nothing")); assert.equal(g.show("ana/shop", br, "s.txt"), "s");
  assert.match(said(r, id), /"Auto-fix #21 in ana\/web: The check \\"tests\\" failed/, "the chat says which one");
  // Three in a row: web's stops. Shop's, turned on now, has its own three.
  await g.fails("ana/web", 21, "tests", 604); await settle(r); assert.equal(asked(r).length, 3);
  assert.equal((await fix(r, id)).project.autofix, true); does(r, [], "Fixed.");
  await g.fails("ana/shop", 20, "tests", 605); await settle(r); assert.equal(asked(r).length, 4); assert.match(asked(r)[3], /#20 in ana\/shop, on/); assert.doesNotMatch(asked(r)[3], /other repositories: work/);
  assert.deepEqual([r.meta(id).autofixTries, r.meta(id).fixes["ana/web"].tries], [1, 3]);
  // Somebody writes: every one has its tries back.
  await turn(r, id, []); assert.deepEqual([r.meta(id).autofixTries, r.meta(id).fixes["ana/web"].tries], [0, 0]);
  await g.fails("ana/web", 21, "tests", 606); await settle(r); assert.equal(asked(r).length, 5);
}));

test("a chat from before: its first pull request's switch and tries go on working as they were kept", going(async (r, g) => {
  const id = await both(r);
  await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), autofix: true, autofixTries: 2 }); does(r, [], "Fixed.");
  await g.fails("ana/shop", 20, "tests", 610); await settle(r); assert.equal(asked(r).length, 1); assert.equal(r.meta(id).autofixTries, 3); assert.equal(r.meta(id).fixes, undefined);
  await g.fails("ana/shop", 20, "tests", 611); await settle(r); assert.equal(asked(r).length, 1);
  assert.deepEqual(r.keys("coder/autofix-watch/"), ["coder/autofix-watch/u1__" + id + ".json"], "its record is where it was");
}));

test("several at once wait in line in the same chat: one turn at a time, each naming its repository and pull request; a reply goes to its own", going(async (r, g) => {
  const id = await both(r); await fix(r, id); await fix(r, id, "ana/web"); r.seen.length = 0;
  r.hold = () => true; await r.send(id, "work"); await r.gate(1);
  await g.fails("ana/web", 21, "build", 620); const c = await g.says("ana/web", 21, "ben", "Name it total."); await g.fails("ana/shop", 20, "lint", 621); await r.tick();
  assert.equal(g.jobs().length, 2, "one for each pull request; the comment joined web's"); assert.equal(r.gates.length, 1, "nothing starts meanwhile");
  const list = [use("reply_review", { comment_id: c, body: "Renamed." })];
  r.open(); r.answer = (q) => { const t = asked({ seen: [q] }).at(-1) || ""; return /ana\/web, on/.test(t) && list.length ? list.pop() : say("Fixed."); };
  await r.until(id); await settle(r); await settle(r);
  const q = asked(r); assert.equal(q.length, 2); assert.equal(g.jobs().length, 0);
  const web = q.find((x) => /#21 in ana\/web/.test(x)), shop = q.find((x) => /#20 in ana\/shop/.test(x));
  assert.match(web, /build broke in ana\/web/); assert.match(web, /AND MORE, came while this waited[\s\S]*@ben's comment/); assert.doesNotMatch(web, /lint/); assert.match(shop, /lint broke in ana\/shop/); assert.doesNotMatch(shop, /build broke/);
  assert.deepEqual(g.replies.map((x) => [x.repo, x.pr, x.id]), [["ana/web", 21, c]]); assert.match(said(r, id), /Answered in 1 review thread on pull request #21 in ana\/web/);
}));

test("no switch where Coder can't push or there is no pull request; off, taken out, closed, merged, archived and deleted stop their own watch only", going(async (r, g) => {
  const id = await both(r);
  const ro = await fix(r, id, "bob/tools"); assert.equal(ro.status, 409); assert.match(ro.error, /read bob\/tools but not push/); assert.equal((await fix(r, id, "ana/none")).status, 404);
  await r.json("projects/" + id + "/repos?repo=bob%2Ftools", { method: "DELETE" }); await r.json("projects/" + id + "/repos", post({ repo: "ana/api" }));
  assert.match((await fix(r, id, "ana/api")).error, /no pull request in ana\/api yet/);
  await fix(r, id); await fix(r, id, "ana/web"); assert.deepEqual(watches(r), ["ana/shop#20", "ana/web#21"]);
  // Off: what waited to start for it goes too.
  await g.fails("ana/web", 21, "tests", 630); await g.fails("ana/shop", 20, "tests", 631); assert.equal(g.jobs().length, 2);
  await fix(r, id, "ana/web", false); assert.deepEqual(watches(r), ["ana/shop#20"]); assert.deepEqual(g.jobs().map((j) => j.repo), ["ana/shop"]);
  // Archived: nothing starts, and what waited is dropped; unarchived, it is watched again.
  await fix(r, id, "ana/web"); await r.json("projects/" + id + "/archive", post({ archived: true })); await g.fails("ana/web", 21, "tests", 632); await looks(r); await settle(r); assert.equal(asked(r).length, 0); assert.equal(g.jobs().length, 0);
  await r.json("projects/" + id + "/archive", post({ archived: false })); does(r, [], "Fixed."); await g.fails("ana/web", 21, "tests", 633); await settle(r); assert.equal(asked(r).length, 1);
  // Merged: its own only. A comment on it afterwards starts nothing.
  await g.closes("ana/shop", 20); assert.deepEqual(watches(r), ["ana/web#21"]); assert.deepEqual([r.meta(id).autofix, r.meta(id).fixes["ana/web"].on], [undefined, true]);
  await g.says("ana/shop", 20, "ana", "Too late."); await settle(r); assert.equal(asked(r).length, 1);
  // Taken out of the chat: neither watched nor found by its branch.
  const branch = "coder/github-branches/ana__web__coder__" + id + ".json"; assert.deepEqual(r.bucket.read(branch), { uid: "u1", id });
  await r.json("projects/" + id + "/repos?repo=ana%2Fweb", { method: "DELETE" }); assert.deepEqual(watches(r), []); assert.equal(r.bucket.read(branch), null); assert.equal(r.meta(id).fixes["ana/web"], undefined);
  await g.fails("ana/web", 21, "tests", 634); assert.equal(g.jobs().length, 0);
  // Deleted: every one.
  await r.json("projects/" + id + "/repos", post({ repo: "ana/web" })); assert.equal((await fix(r, id, "ana/web")).status, 200); assert.deepEqual(watches(r), ["ana/web#21"]);
  assert.equal((await r.json("projects/" + id, { method: "DELETE" })).status, 200); assert.deepEqual(watches(r), []); assert.deepEqual(r.keys("coder/github-branches/"), []);
}));

test("asked for in the chat: an address in one of its repositories, one in a repository it doesn't have, and stop watching either", going(async (r, g) => {
  const id = await start(r, { repo: "ana/shop", repos: [{ repo: "ana/web" }] });
  g.pull("ana/web", 40, "next"); g.pull("ana/api", 41, "next"); g.pull("bob/tools", 42, "next"); g.pull("ana/web", 43, "next", { state: "closed" });
  const web = "https://github.com/ana/web/pull/40", api = "https://github.com/ana/api/pull/41";
  await turn(r, id, [use("auto_fix", { pr: web }), use("auto_fix", { pr: api })]);
  assert.deepEqual(watches(r), ["ana/api#41", "ana/web#40"]); const m = r.meta(id);
  assert.deepEqual(m.repos.map((x) => [x.repo, x.branch, x.base]), [["ana/web", "next", "main"], ["ana/api", "next", "trunk"]]); assert.deepEqual([m.autofix, m.branch, m.fixes["ana/web"].on, m.fixes["ana/api"].on], [undefined, "coder/" + id, true, true]);
  assert.match(said(r, id), /Auto-fix is on for pull request #40 in ana\/web[^"]*on its branch next/); assert.match(said(r, id), /#41 in ana\/api[^"]*which now has ana\/api too/);
  // Each works on its pull request's own branch, and is pushed there.
  does(r, ["cat ../" + id + "-x2/next.txt && echo a > ../" + id + "-x2/a.txt"], "Fixed."); await g.fails("ana/api", 41, "tests", 640); await settle(r);
  assert.equal(g.show("ana/api", "next", "a.txt"), "a"); assert.ok(!g.has("ana/api", "coder/" + id)); assert.match(said(r, id), /Pushed to the branch next in ana\/api/);
  // Stop watching: that one only, by its number.
  await turn(r, id, [use("auto_fix", { pr: "40", on: false })]); assert.deepEqual(watches(r), ["ana/api#41"]); assert.match(said(r, id), /Auto-fix is off for pull request #40 in ana\/web/);
  // What can't be: read-only, closed.
  await turn(r, id, [use("auto_fix", { pr: "https://github.com/bob/tools/pull/42" }), use("auto_fix", { pr: "43", repo: "ana/web" })]);
  assert.match(said(r, id), /you can read bob\/tools but not push to it/); assert.match(said(r, id), /pull request #43 in ana\/web is closed/); assert.deepEqual(r.meta(id).repos.length, 2);
  // Work only on Coder's machine is never left behind on another branch.
  g.pull("ana/shop", 44, "feature"); const now = { ...r.meta(id), unpushed: 1, repoWork: { "ana/web": { unpushed: 2 } } }, ask = (pr, m = now) => autofixFor(r.env, r.bucket, "u1", m, { pr }, "t", r.deps.fetchFn);
  const left = await ask("https://github.com/ana/shop/pull/44"); assert.equal(left.meta, undefined); assert.match(left.note, /1 commit in ana\/shop that isn't on GitHub yet, on coder\//);
  g.pull("ana/web", 45, "main2"); execFileSync("git", ["-C", g.bareOf("ana/web"), "branch", "main2", "main"]); assert.match((await ask("https://github.com/ana/web/pull/45")).note, /2 commits in ana\/web that aren't on GitHub yet, on next/);
  // The first one moved onto a pull request's branch: the added ones stay on theirs.
  const moved = await ask("https://github.com/ana/shop/pull/44", { ...now, unpushed: 0, repos: [{ repo: "ana/web", base: "main" }] }); assert.deepEqual([moved.meta.branch, moved.meta.repos[0].branch, moved.meta.autofix], ["feature", "coder/" + id, true]);
}));

test("the look every few minutes sees each pull request's missed comment and conflict, with its base branch as GitHub has it now", going(async (r, g) => {
  const id = await both(r); await fix(r, id, "ana/web"); const hook = g.hook; g.hook = async () => 0; await g.says("ana/web", 21, "ana", "Use a table."); g.hook = hook;
  const work = mkdtempSync(join(tmpdir(), "late-")), git = (...a) => execFileSync("git", ["-C", work, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { stdio: "ignore" });
  git("clone", "-q", g.bareOf("ana/web"), "."); writeFileSync(join(work, "late.txt"), "late\n"); git("add", "."); git("commit", "-qm", "late"); git("push", "-q", "origin", "HEAD:main"); g.prOf("ana/web", 21).mergeable = false;
  assert.equal((await looks(r)).found, 2); does(r, ["git -C ../" + id + "-x1 show origin/main:late.txt > ../" + id + "-x1/got.txt"], "Fixed."); await settle(r);
  assert.equal(asked(r).length, 1); assert.match(asked(r)[0], /Use a table\.[\s\S]*has conflicts with its base branch main/); assert.equal(g.show("ana/web", "coder/" + id, "got.txt"), "late");
  g.prOf("ana/web", 21).state = "closed"; for (const k of r.keys("coder/autofix-watch/")) await put(r, k, { ...r.bucket.read(k), soon: true }); await looks(r); assert.deepEqual(watches(r), []); assert.equal(r.meta(id).fixes["ana/web"].on, undefined);
}));

test("the machine is told each repository's branch, and Coder which one is not the chat's", () => {
  const m = { repo: "a/a", branch: "coder/x", repos: [{ repo: "a/b", base: "main", branch: "next" }, { repo: "a/c", base: "main" }] };
  assert.deepEqual(extraFor(m).map((x) => x.branch), ["next", "coder/x"]);
  const t = extrasNote(extraFor(m).map((x) => ({ ...x, dir: "/d" })), "coder/x"); assert.match(t, /a\/b in \/d \(from main, on the branch next\)/); assert.match(t, /a\/c in \/d \(from main\)/);
});
