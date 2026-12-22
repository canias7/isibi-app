// STARTING A CHAT AND GITHUB PROJECTS AT THEIR LIMITS, IN THE PAGE (2026-12-22, docs/features/chats-github-rewind.md): the page in
// Chromium, the REAL list of folders (desktop/folders.js) with a repository on this disk in GitHub's place, and the real local
// runner with a scripted model. No model, no network, no account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, renameSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withChat, chromium, say, seesText, waitFor, sleep, mine, chatText, idle } from "./chat-harness.mjs";

const { makeFolders } = createRequire(import.meta.url)("../desktop/folders.js");
const skip = { skip: !chromium && "playwright not installed" };
const G = { ...process.env, GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@test.dev", GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@test.dev" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: G, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

/** A repository in GitHub's place: main and the branches asked for. */
function origin(names = [], many = 0) {
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), "sg-"))), bare = join(top, "bare.git"), seed = join(top, "seed"), empty = join(top, "empty.git");
  for (const d of [bare, seed, empty]) mkdirSync(d);
  git(bare, "init", "-q", "--bare", "-b", "main"); git(empty, "init", "-q", "--bare", "-b", "main"); git(seed, "init", "-q", "-b", "main");
  writeFileSync(join(seed, "a.txt"), "main\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "one"); git(seed, "push", "-q", bare, "main");
  for (const b of names) { git(seed, "switch", "-q", "-c", b, "main"); writeFileSync(join(seed, "a.txt"), b + "\n"); git(seed, "commit", "-qam", b); git(seed, "push", "-q", bare, b); }
  const sha = git(bare, "rev-parse", "main");
  for (let i = 0; i < many; i++) writeFileSync(join(bare, "refs", "heads", "b" + String(i).padStart(4, "0")), sha + "\n");
  return { top, bare, empty, done: () => rmSync(top, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }) };
}
/** The page with the real folder list, GitHub connected and its repositories. `st`: what the test changes as it goes. */
async function withGithub(o, f, { answer = () => say("Done."), ...opts } = {}) {
  const st = { repos: { status: 200, body: { repos: [{ repo: "ana/shop" }, { repo: "ana/new" }] } }, slowScratch: 0, scratched: 0 };
  let F = null;
  const onCtx = async (ctx, c, D) => {
    F = makeFolders({ file: join(c.home, "app", "folders.json"), home: c.home, remote: (r) => (r === "ana/new" ? o.empty : o.bare) });
    for (const p of [c.proj, c.blog]) { F.add(p); F.trust(p); }
    const run = D.runner;
    D.runner = async (x) => { if (x.op === "start" && x.folder && !F.isTrusted(x.folder)) throw new Error("Only a trusted folder can be used."); return run(x); };
    await ctx.exposeBinding("__folders", async (_s, op, ...a) => {
      if (op === "scratch") { st.scratched++; if (st.slowScratch) await sleep(st.slowScratch); return F.scratch(); }
      if (op === "claim") return F.claim(a[0], a[1]);
      if (op === "clone") { const r = await F.clone(a[0], a[1]); if (r.path) F.trust(r.path); return r.path ? { ...r, trusted: true } : r; }
      return F[op](...a);
    });
    await ctx.addInitScript(() => { const L = window.gofartherDesktop.local, w = (op) => (...a) => window.__folders(op, ...a.filter((x) => typeof x === "string"));
      Object.assign(L, { recent: w("recent"), trust: w("trust"), forget: w("forget"), scratch: w("scratch"), clone: w("clone"), branches: w("branches"), dropWorktree: w("drop"), claimWorktree: w("claim") }); });
  };
  try {
    await withChat(answer, async (s) => {
      s.state.onApi = (m, u) => (u.pathname === "/api/coder/github" ? { body: { connected: true, login: "ana" } } : u.pathname === "/api/coder/github/repos" ? st.repos : null);
      await s.p.reload({ waitUntil: "domcontentloaded" }); await s.p.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" });
      await s.p.click("#cdSideNew"); await s.p.waitForSelector("#cdNlForm");
      await f({ ...s, F, st });
      assert.deepEqual(s.errors, []);
    }, { ...opts, onCtx });
  } finally { o.done(); }
}
const ask = async (p, t) => { await p.fill("#cdNlIn", t); await p.press("#cdNlIn", "Enter"); };

test("SG1 a list of repositories that can't be read says why, with Try again; a list GitHub cut says so", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p, st }) => {
    await p.waitForSelector('[data-clone="ana/shop"]');
    st.repos = { status: 401, body: { error: "Your GitHub sign-in ended. Connect GitHub again." } };
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlRepoErr");
    assert.match(await p.textContent("#cdNlRepoErr"), /Your GitHub sign-in ended\. Connect GitHub again\./);
    assert.equal(/No repositories yet/.test(await p.textContent("#cdNlPick")), false);
    st.repos = { status: 200, body: { repos: [{ repo: "ana/shop" }], partial: true, ssoHidden: true } };
    await p.click("[data-nl-reporetry]"); await p.waitForSelector('[data-clone="ana/shop"]');
    const card = await p.textContent("#cdNlPick");
    assert.match(card, /This list isn’t complete/); assert.match(card, /your organization asks you to sign in/);
  });
});

test("SG2 branches with #, @, + and accents are there and start; of 1,500 the first 200 show, said, and search finds the rest", skip, async () => {
  const o = origin(["fix#12", "dependabot/npm/@types/node-20", "été/plage"], 1500);
  await withGithub(o, async ({ p, D }) => {
    await p.click('[data-clone="ana/shop"]'); await p.waitForSelector("#cdNlBrQ");
    assert.equal(await p.locator("[data-nl-br]").count(), 200);
    assert.match(await p.textContent("#cdNlBrMore"), /200 of 1,504 branches shown/);
    for (const b of ["b1499", "@types", "été"]) { await p.fill("#cdNlBrQ", b); await p.waitForFunction(() => document.querySelectorAll("[data-nl-br]").length === 1); }
    assert.equal(await p.locator("#cdNlBrMore").count(), 0);
    await p.fill("#cdNlBrQ", "fix#12"); await p.waitForFunction(() => document.querySelectorAll("[data-nl-br]").length === 1);
    await p.click("[data-nl-br]"); await p.waitForSelector("#cdNlGhPicked");
    await ask(p, "Look around"); await seesText(p, "Done.");
    assert.equal(D.turns.length, 1);
  });
});

test("SG3 a repository with nothing in it says so, and offers no start that can't work", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p }) => {
    await p.click('[data-clone="ana/new"]'); await seesText(p, "ana/new has no commits yet");
    assert.equal(await p.locator("[data-nl-br]").count(), 0);
  });
});

test("SG4 GitHub away or refusing: the chat starts from the copy here, and says it is old; kept after a reload", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p, F, chats }) => {
    await F.clone("ana/shop");
    await p.click('[data-clone="ana/shop"]'); await p.waitForSelector("[data-nl-br]"); await p.click('[data-nl-br="main"]');
    renameSync(o.bare, o.bare + "-gone");
    await ask(p, "Look around"); await seesText(p, "Done."); await idle(p);
    assert.match(await chatText(p), /starting from the copy already on this computer/);
    const x = [...chats.values()].find((c) => /^local-run/.test(c.meta.id));
    assert.deepEqual(x.events.filter((e) => e.type === "note").length, 1, "saved with the chat, once");
    assert.ok(x.events.findIndex((e) => e.type === "note") < x.events.findIndex((e) => e.type === "user"));
  });
});

test("SG5 Enter twice fast with no folder: one folder, one chat, one message, no error", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p, st, state, D }) => {
    st.slowScratch = 400;
    await p.fill("#cdNlIn", "Make a page"); await p.press("#cdNlIn", "Enter"); await sleep(60); await p.press("#cdNlIn", "Enter").catch(() => {});
    await seesText(p, "Done."); await idle(p);
    assert.deepEqual([st.scratched, state.made, D.turns.length], [1, 1, 1]);
    assert.deepEqual(await mine(p), ["Make a page"]);
    assert.equal(/could not be started/.test(await p.textContent("body")), false);
  });
});

test("SG6 an older chat's folder is still trusted after 60 chats with no folder", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p, F, SHOP, D }) => {
    for (let i = 0; i < 60; i++) F.scratch(Date.now() + i);
    await p.click('.gf-item[data-chat="' + SHOP + '"]'); await seesText(p, "Fixed the cart total.");
    await p.fill("#cdIn", "And the tests?"); await p.press("#cdIn", "Enter"); await waitFor(() => D.turns.length === 1, 8000);
    await sleep(200);
    assert.equal(/Only a trusted folder/.test(await p.textContent("body")), false);
    assert.equal(D.turns.length, 1);
  });
});

test("SG7 the new chat can't be made (offline): the message stays in the box with the reason and never goes to the chat open before; Enter starts it once back", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p, state, D, SHOP }) => {
    await p.click('.gf-item[data-chat="' + SHOP + '"]'); await seesText(p, "Fixed the cart total.");
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
    state.fail = (m, u) => (m === "POST" && u === "/api/coder/projects" ? 0 : null);
    await ask(p, "Make a page"); await p.waitForSelector("#cdNlErr");
    await waitFor(async () => (await p.inputValue("#cdNlIn").catch(() => "")) === "Make a page", 4000);
    assert.equal(await p.inputValue("#cdNlIn"), "Make a page");
    assert.deepEqual(D.turns.map((t) => t.text), [], "nothing went to the other chat");
    state.fail = null;
    await p.press("#cdNlIn", "Enter"); await seesText(p, "Done.");
    assert.deepEqual([state.made, D.turns.length, D.turns[0].chat === SHOP], [1, 1, false]);
  });
});

test("SG7b a private chat that couldn't be made is still private when tried again, also with another chat open before", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p, state, D, SHOP }) => {
    // (All the real server answers for a private chat: its turn's setup. private-chat-1219 has the server's side.)
    const was = state.onApi; state.onApi = async (m, u, b) => (/\/projects\/priv-[a-z0-9]+\/local-setup$/.test(u.pathname) && m === "GET" ? { body: { ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" } } : was ? was(m, u, b) : null);
    await p.click('.gf-item[data-chat="' + SHOP + '"]'); await seesText(p, "Fixed the cart total.");
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); await p.click("#cdNlPrivate");
    await p.evaluate(() => { const L = window.gofartherDesktop.local; window.__signin = L.signin; L.signin = async () => ({ ok: false }); });
    await ask(p, "Make a page"); await p.waitForSelector("#cdNlErr");
    assert.equal(await p.isChecked("#cdNlPrivate"), true, "still private"); assert.equal(D.turns.length, 0);
    await p.evaluate(() => { window.gofartherDesktop.local.signin = window.__signin; });
    await p.press("#cdNlIn", "Enter"); await seesText(p, "Done."); await p.waitForSelector("#cdPrivChip");
    assert.deepEqual([state.made || 0, D.turns.length, D.turns[0].chat === SHOP], [0, 1, false], "nothing of it on the server");
  });
});

test("SG8 another chat clicked while the new one is being opened: it stays open, and the message waits in the new chat's box", skip, async () => {
  const o = origin();
  await withGithub(o, async ({ p, state, D, SHOP }) => {
    let let_; const held = new Promise((ok) => { let_ = ok; }), was = state.onApi; let waits = false;
    state.onApi = async (m, u, b) => { if (m === "GET" && /\/projects\/local-run1$/.test(u.pathname) && !waits) { waits = true; await held; } return was(m, u, b); };
    await ask(p, "Make a page"); await waitFor(() => waits, 8000);
    await p.click('.gf-item[data-chat="' + SHOP + '"]'); await seesText(p, "Fixed the cart total.");
    let_(); await sleep(500);
    assert.match(await chatText(p), /Fixed the cart total\./); assert.equal(D.turns.length, 0);
    await p.click('.gf-item[data-chat="local-run1"]');
    await p.waitForFunction(() => document.querySelector("#cdIn") && document.querySelector("#cdIn").value === "Make a page");
  });
});

test("SG9 a branch's open pull request wins over an older closed one someone commented on later; branch names with # @ + and accents reach GitHub whole", async () => {
  const { prStatuses, branchNameOk, branchAt } = await import("../src/coder-github.mjs");
  const pr = (number, state, ref, x = {}) => ({ number, state, head: { ref, repo: { full_name: "ana/shop" } }, ...x });
  const f = async () => new Response(JSON.stringify([pr(3, "closed", "fix#12"), pr(8, "open", "fix#12"), pr(2, "closed", "b", { merged_at: "2026-12-01" }), pr(1, "closed", "b")]), { status: 200 });
  assert.deepEqual(await prStatuses("t", "ana/shop", f), [{ branch: "fix#12", number: 8, state: "open" }, { branch: "b", number: 2, state: "merged" }]);
  for (const b of ["fix#12", "deps/@types/node", "a+b", "été/plage"]) assert.equal(branchNameOk(b), b);
  for (const b of ["-x", "a..b", "a b", "a~1", "x.lock", "x.lock/y", "a:b", "@{u}", "/a", "a/", "a\\b", "@", ""]) assert.equal(branchNameOk(b), "", b);
  const asked = [];
  const g = async (u, o) => { asked.push([(o && o.method) || "GET", String(u)]); return new Response(JSON.stringify({ object: { sha: "a".repeat(40) } }), { status: 200 }); };
  assert.deepEqual(await branchAt("t", "ana/shop", "fix#12", "été/x", g), { ok: true });
  assert.match(asked[0][1], /\/git\/ref\/heads\/fix%2312$/);
});
