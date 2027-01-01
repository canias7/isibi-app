// A MATE THAT WATCHES A REPOSITORY'S REVIEWS (2027-01-01; src/gloopy-watches.mjs githubSaid): a review somebody was only asked for is told as that.
// It said "New review" though none had come. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { watchAsk } from "../src/gloopy-watches.mjs";
import { readNews } from "../src/coder-push.mjs";

test("a review asked for, and one that came", async () => {
  const r = await ghRig();
  try {
    r.env.GLOOPY_ON = "on"; r.deps.gloopyCloud = { allowed: () => true };
    const me = { uid: "u1", email: "me@x.y", chat: "local-m1", page: true }, o = { now: Date.now(), fetchFn: r.deps.fetchFn };
    const made = await watchAsk(r.env, r.bucket, me, { action: "add", kind: "github", repo: REPO, on: ["review"], task: "Say it.", name: "Reviews" }, o); assert.ok(made.ok, made.error);
    const told = async () => (await readNews(r.bucket, "u1")).news.map((n) => n.body).at(-1);
    await r.g.hook("pull_request", { action: "review_requested", pull_request: { ...r.g.prs[5] } });
    assert.equal(await told(), "Review asked for in " + REPO + " #5");
    await r.g.hook("pull_request_review", { action: "submitted", pull_request: { ...r.g.prs[5] }, review: { id: 9, state: "approved", body: "Good", html_url: "https://github.com/x" } });
    assert.equal(await told(), "New review in " + REPO + " #5");
  } finally { await r.stop(); }
});
