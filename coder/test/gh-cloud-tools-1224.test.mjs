// CODER'S GITHUB TOOLS IN A CLOUD CHAT (2026-12-24): `pull` brings GitHub's newer commits into the chat's copy (server.mjs
// pullMidTurn, real git), and `review` takes a pull request's number (its diff, src/coder-envapi.mjs pr_diff). No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { say, run, sleep } from "./fixtures/cloud-rig.mjs";
import { handleEnvApi } from "../src/coder-envapi.mjs";
import { modelPass } from "../src/coder-model-gate.mjs";
import { CODER_TOOLS, cloudGhOff } from "../container/coder-agent.mjs";

const tool = (name, args) => say("", [{ id: "t" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: JSON.stringify(args) } }]);
const last = (r) => String(r.seen.at(-1).messages.filter((m) => m.role === "tool").at(-1).content);

test("pull: up to date, a fast-forward, a merge, and a conflict that changes nothing", async () => {
  const r = await ghRig(), g = r.g; let steps = []; const seen = new Set();
  r.answer = () => (steps.length ? steps.shift() : say("Done."));
  const ask = async (id, ...s) => { steps = s; const x = await r.send(id, "go"); assert.equal(x.status, 200, JSON.stringify(x)); for (let i = 0; i < 400; i++) { const st = await r.state(id); if (!st.running && st.project.status !== "running") break; for (const e of st.events) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); await r.json("projects/" + id + "/answer", { method: "POST", body: { pid: e.pid, choice: "yes" } }); } await sleep(30); } return last(r); };
  const main = (file, text) => { g.git("checkout", "-q", "main"); writeFileSync(join(g.work, file), text); g.git("add", "."); g.git("commit", "-qm", "main " + file + text.length); g.git("push", "-q", g.bare, "main"); };
  try {
    const p = await r.json("projects", { method: "POST", body: { repo: REPO } }); assert.equal(p.status, 200, JSON.stringify(p));
    const id = p.project.id;
    assert.match(await ask(id, tool("pull", {})), /already up to date with origin\/main/);
    main("b.txt", "b\n");
    assert.match(await ask(id, tool("pull", { branch: "main" })), /pulled origin\/main \(fast-forward\)/);
    main("c.txt", "c\n");
    assert.match(await ask(id, run("echo d > d.txt && git add d.txt && git -c user.name=t -c user.email=t@t commit -qm d"), tool("pull", { branch: "main" })), /pulled origin\/main \(merge\)/);
    main("d.txt", "other\n");
    assert.match(await ask(id, tool("pull", { branch: "main" })), /changed the same lines in d\.txt, so the merge was undone/);
    assert.match(await ask(id, run("cat d.txt; git status --short | wc -l")), /^d\n0/m);
    assert.match(await ask(id, tool("pull", { branch: "nope" })), /GitHub has no branch nope/);
  } finally { r.stop(); }
});

test("review by number: the pull request's diff, of the chat's own repositories only, and never in a job from GitHub", async () => {
  const r = await ghRig(), real = globalThis.fetch;
  try {
    const id = (await r.json("projects", { method: "POST", body: { repo: REPO } })).project.id, chat = "u1/" + id, until = String(Date.now() + 60_000);
    globalThis.fetch = r.deps.fetchFn; r.env.CODER_MODEL_KEY = r.env.CODER_MODEL_KEY || "k";
    const pass = await modelPass(r.env, chat, "0", until);
    const ask = async (b) => (await handleEnvApi(new Request("https://x/api/coder/environment", { method: "POST", headers: { "x-coder-chat": chat, "x-coder-turn": "0", "x-coder-until": until, "x-coder-model": pass }, body: JSON.stringify({ action: "pr_diff", ...b }) }), r.env)).json();
    const d = await ask({ pr: "5" }); assert.match(d.text || JSON.stringify(d), /\+two/);
    assert.match((await ask({ pr: "https://github.com/eve/x/pull/1" })).error, /not one of this chat's repositories/);
    assert.match((await ask({ pr: "99" })).error, /no pull request #99/);
    await r.bucket.put("coder/u1/" + id + "/meta.json", JSON.stringify({ ...r.meta(id), jobFromGithub: true }));
    assert.match((await ask({ pr: "5" })).error, /started from GitHub/);
  } finally { globalThis.fetch = real; r.stop(); }
});

test("the tools a cloud chat is offered: pull is one of them", () => {
  assert.equal(cloudGhOff("pull", false), false); assert.equal(cloudGhOff("open_in_split_view", false), true);
  assert.match(CODER_TOOLS.find((t) => t.function.name === "review").function.description, /pull request's number/);
});
