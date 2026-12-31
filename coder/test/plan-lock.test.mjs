// WITHOUT A PLAN, ON THE SERVER (2026-12-31; src/plan-lock.mjs): an account that never had a plan, or whose plan ended or was refunded,
// is refused everything that changes or starts something, and can still read, change its settings, and take things away or off. Any other
// state of a plan, a free account, a team's place, and plans switched off: as before. The real routes, with the plan's fakes; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig } from "./fixtures/mate-rig.mjs";
import { planSpace, planEnv, member, KEYS } from "./plan-fakes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { monthOf } from "../src/plan-config.mjs";
import { newPlace } from "../src/team-place.mjs";
import { freeWithoutPlan, takesAway, planLock } from "../src/plan-lock.mjs";
import { handleCoder, coderAllowed } from "../src/coder-routes.mjs";
import { makeState, seal, STATE_COOKIE } from "../src/coder-github.mjs";
import { STATE_COOKIE as MCP_COOKIE } from "../src/coder-mcp.mjs";
import { walletStart, WALLET_COOKIE } from "../src/gloopy-wallets.mjs";
import { handleDesktopVault, DESKTOP_VAULT_PATH } from "../src/gloopy-desktop.mjs";
import { handleLocalEnv, ENV_PATH } from "../src/coder-envapi.mjs";
import { handleRemote, REMOTE_PREFIX } from "../src/coder-remote.mjs";
import * as L from "../src/coder-local.mjs";

/** A world with plans on; `state`: what u1 has. */
async function world(state, more = {}) {
  const r = await rig({ users: { u1: state === "free" ? "owner@x.test" : "me@x.y", u2: "two@x.y" } });
  Object.assign(r.env, KEYS, { CODER_PLANS: "on", PLAN_ACCOUNT: planSpace(), CODER_USERS: "owner@x.test,everyone", GLOOPY_USERS: "everyone", GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", CODER_PUBLIC_URL: "https://gofarther.dev", APP_ORIGIN: "https://gofarther.dev" }, more);
  const now = Date.now(), day = 86400000, sub = async (status, start, end) => { await account(r.env, "u1", "customer", { id: "cus_u1" }); const { seq } = await account(r.env, "u1", "seq"); await account(r.env, "u1", "apply", { seq, customer: "cus_u1", sub: { id: "sub_u1", status, plan: "pro", every: "month", start, end } }); };
  if (state === "active" || state === "used") await member(r.env);
  if (state === "used") { await account(r.env, "u1", "open", { id: "all", est: 1, who: "mate" }); await account(r.env, "u1", "close", { id: "all", ticks: monthOf("pro") * 1.1 }); }
  if (state === "ending") await sub("ending", now - day, now + 9 * day);
  if (state === "past_due") await sub("past_due", now - day, now + 29 * day);
  if (state === "unpaid") await sub("past_due", now - 20 * day, now + 10 * day);
  if (["disputed", "refunded"].includes(state)) await sub(state, now - day, now + 29 * day);
  if (state === "ended") await sub("ended", now - 40 * day, now - 10 * day);
  r.env.PLAN_ACCOUNT.calls = 0;
  return r;
}
const LOCKED = { none: "none", ended: "ended", refunded: "ended" }, OPEN = ["active", "ending", "used", "past_due", "unpaid", "disputed", "free"];
/** What does something, one of each kind; the last ones don't exist: a route nobody wrote down is refused too. */
const DOES = [
  ["POST", "projects", { scratch: true }], ["POST", "projects/some-chat/rename", { title: "x" }], ["POST", "projects/some-chat/archive", { archived: true }], ["POST", "projects/some-chat/answer", { pid: "p", decision: "once" }],
  ["POST", "projects/some-chat/mode", { mode: "auto" }], ["POST", "projects/some-chat/share", { visibility: "public" }], ["POST", "projects/some-chat/background", { move: true }], ["POST", "projects/some-chat/background", { helper: "a1", text: "hi" }], ["POST", "projects/some-chat/warm", {}],
  ["PUT", "projects/gloopy-main/files?name=a.txt", { x: 1 }], ["POST", "projects/gloopy-main/schedules", { add: { name: "News" } }], ["POST", "projects/gloopy-main/schedules", { run: "s1" }], ["POST", "projects/gloopy-main/schedules", { resume: "s1" }], ["POST", "projects/gloopy-main/schedules", { paused: false }],
  ["POST", "projects/gloopy-main/permissions", { set: { buy: "allow" } }], ["POST", "projects/gloopy-main/logins", { add: { site: "a.com", username: "a", password: "b" } }], ["POST", "projects/gloopy-main/webhooks", { reveal: "w1" }], ["POST", "projects/gloopy-main/watches", { action: "add", url: "https://a.com" }], ["POST", "projects/gloopy-main/wallets", { connect: "link" }],
  ["POST", "gloopy/chats", { name: "Travel" }], ["POST", "gloopy/chats/gloopy-main", { name: "Else" }], ["POST", "gloopy/groups", { name: "G", members: [] }], ["POST", "gloopy/routines", { do: "add", id: "r1" }], ["POST", "gloopy/notes", { notes: "x" }], ["POST", "gloopy/share", { chat: "gloopy-main", skills: [], schedules: [] }],
  ["GET", "github/start"], ["POST", "github/finish", { code: "c", state: "s" }], ["POST", "github/state", { off: false }], ["POST", "connectors", { name: "Notion", url: "https://mcp.notion.com/mcp" }], ["POST", "connectors/finish?for=mates", { state: "s", code: "c" }], ["POST", "connectors/cabcdefg", {}], ["POST", "connectors/cabcdefg/state", { disabled: false }], ["POST", "connectors/cabcdefg/perms", { tool: "a", perm: "allow" }], ["POST", "connectors/settings", { allOff: false }],
  ["POST", "skills", { name: "a", when: "b", text: "c" }], ["POST", "skills/s1/on", { on: true }], ["PUT", "skills/s1", { text: "c" }], ["POST", "owner-skills", { name: "a" }], ["POST", "plugins", { name: "a" }], ["POST", "plugins/a/enabled", { enabled: true }], ["POST", "plugins/marketplaces", { source: "https://x.test/a.git" }],
  ["POST", "schedules", { create: { name: "a" } }], ["POST", "schedules", { trigger: "t1", run: true }], ["POST", "schedules", { trigger: "t1", enabled: true }], ["POST", "schedules", { trigger: "t1", remove: true, run: true }], ["POST", "schedules", { createAlert: { instructions: "x" } }],
  ["POST", "pages", { create: "doc" }], ["POST", "pages", { share: "p1", public: true }], ["POST", "pages", { restore: "p1", version: 1 }], ["POST", "pages", { pauseReplies: "p1", on: false }], ["POST", "environments", { name: "a" }], ["POST", "tool-choices", { id: "bash", value: "allow" }], ["POST", "permissions", { repo: "a/b", kind: "allow", add: "Bash" }], ["POST", "memory", { item: "personal", was: null, text: "x" }],
  ["POST", "voice/mate", {}], ["POST", "voice/sample", { voice: "a" }], ["POST", "something/nobody/wrote/down", { a: 1 }], ["PATCH", "projects/some-chat", { a: 1 }],
];
/** What goes on: looking, the account's own settings, and taking away. */
const GOES = [
  ["GET", "projects"], ["GET", "gloopy"], ["GET", "gloopy/chats"], ["GET", "connectors"], ["GET", "skills"], ["GET", "schedules/all"], ["GET", "pages"], ["GET", "settings"], ["GET", "memory"], ["GET", "projects/gloopy-main/permissions"], ["GET", "projects/gloopy-main/storage"],
  ["POST", "settings", { prefs: {} }], ["POST", "push/settings", { decides: false }], ["POST", "push/away", { id: "some-chat" }], ["POST", "profile", { name: "Ana" }], ["POST", "github/disconnect", {}], ["POST", "connectors/ended", { id: "n1" }],
  ["DELETE", "connectors/cabcdefg"], ["POST", "connectors/cabcdefg/state", { disabled: true }], ["POST", "connectors/settings", { allOff: true }], ["DELETE", "skills/s1"], ["POST", "skills/s1/on", { on: false }], ["DELETE", "projects/some-chat"], ["POST", "projects/some-chat/stop", {}], ["POST", "projects/some-chat/share", { visibility: "private" }], ["POST", "projects/some-chat/queue", { remove: "q1" }], ["POST", "projects/some-chat/background", { id: "job1" }],
  ["POST", "projects/gloopy-main/schedules", { remove: "s1" }], ["POST", "projects/gloopy-main/schedules", { pause: "s1" }], ["POST", "projects/gloopy-main/schedules", { paused: true }], ["POST", "projects/gloopy-main/logins", { remove: "l1" }], ["POST", "projects/gloopy-main/storage", { remove: "f1" }], ["POST", "projects/gloopy-main/watches", { action: "pause", id: "w1" }],
  ["POST", "schedules", { trigger: "t1", remove: true }], ["POST", "schedules", { trigger: "t1", enabled: false }], ["POST", "schedules", { alert: "a1", remove: true }], ["POST", "pages", { open: "p1" }], ["POST", "pages", { versions: "p1" }], ["POST", "pages", { view: "p1", version: 1 }], ["POST", "pages", { remove: "p1" }], ["POST", "pages", { share: "p1", public: false }], ["POST", "gloopy/routines", { do: "dismiss", id: "r1" }],
];
const kept = (r) => [...r.bucket.m].filter(([k]) => !/people|persons?\//.test(k)).map(([k, v]) => k + v.etag).sort().join("\n");

for (const [state, which] of Object.entries(LOCKED)) test("no plan (" + state + "): everything that does something is refused, and nothing is kept", async () => {
  const r = await world(state);
  try {
    await r.json("gloopy"); await r.json("projects"); const was = kept(r);
    for (const [method, path, body] of DOES) {
      const a = await r.json(path, { method, body }), what = method + " " + path + " " + JSON.stringify(body);
      assert.equal(a.status, 402, what + ": " + a.status); assert.equal(a.plan.which, which, what); assert.match(a.error, state === "none" ? /no plan yet/ : /has ended/);
    }
    assert.equal(kept(r), was, "nothing was written"); assert.equal(r.seen.length, 0, "no AI call");
    // (The same words as a message gets.)
    const sent = await r.send("gloopy-main", "Hello"), named = await r.json("gloopy/chats", { method: "POST", body: { name: "A" } });
    assert.deepEqual([sent.status, sent.error, sent.plan], [402, named.error, named.plan]);
  } finally { r.stop(); }
});

test("no plan: looking, settings and taking away go on, and the plan isn't asked for them", async () => {
  const r = await world("none");
  try {
    for (const [method, path, body] of GOES) { const a = await r.json(path, { method, body }); assert.notEqual(a.status, 402, method + " " + path + " " + JSON.stringify(body)); assert.doesNotMatch(String(a.error || ""), /plan could not be checked/); assert.notEqual(a.status, 500, method + " " + path); }
    assert.equal(r.env.PLAN_ACCOUNT.calls, 0, "the plan's record was never asked");
  } finally { r.stop(); }
});

for (const state of OPEN) test("not locked: " + state, async () => {
  const r = await world(state);
  try {
    for (const [method, path, body] of DOES) { if (/wrote\/down/.test(path)) continue; const a = await r.json(path, { method, body }); assert.notEqual(a.status, 402, method + " " + path + ": " + JSON.stringify(a)); }
    const a = await r.json("gloopy/chats", { method: "POST", body: { name: "Travel" } }); assert.equal(a.status, 200); assert.equal(a.project.kind, "gloopy");
    // (New work is stopped at a limit as before, by its own words.)
    if (state !== "active" && state !== "ending" && state !== "free" && state !== "past_due") { const m = await r.send("gloopy-main", "Hello"); assert.equal(m.status, 402); assert.equal(m.plan.which, { used: "month", unpaid: "past_due", disputed: "stopped" }[state]); }
  } finally { r.stop(); }
});

test("plans off, or only counting: nothing is refused and nobody is asked", async () => {
  for (const mode of ["off", "count"]) {
    const r = await world("none", { CODER_PLANS: mode });
    try { assert.equal((await r.json("gloopy/chats", { method: "POST", body: { name: "Travel" } })).status, 200); assert.equal(r.env.PLAN_ACCOUNT.calls, 0, mode); } finally { r.stop(); }
  }
});

test("the plan's record can't be reached: what does something says try again, as sending a message does; looking goes on", async () => {
  const r = await world("active"); r.env.PLAN_ACCOUNT.fail = true;
  try {
    const a = await r.json("gloopy/chats", { method: "POST", body: { name: "Travel" } }), b = await r.send("gloopy-main", "Hello");
    assert.deepEqual([a.status, a.retry, a.error], [503, true, b.error]); assert.equal(b.status, 503); assert.equal((await r.json("gloopy/chats")).status, 200); assert.notEqual((await r.json("skills/s1", { method: "DELETE" })).status, 503);
  } finally { r.stop(); }
});

test("a plan bought opens everything at once, and one that ends closes it", async () => {
  const r = await world("none"), make = (name) => r.json("gloopy/chats", { method: "POST", body: { name } });
  try { assert.equal((await make("One")).status, 402); await member(r.env); assert.equal((await make("One")).status, 200); const { seq } = await account(r.env, "u1", "seq"); await account(r.env, "u1", "apply", { seq, customer: "cus_u1", sub: { id: "sub_u1", status: "ended", plan: "pro", every: "month", start: 1, end: 2 } }); assert.equal((await make("Two")).status, 402); } finally { r.stop(); }
});

test("what the server does by itself is not refused by this: it carries no sign-in", async () => {
  const r = await world("none");
  try {
    const res = await handleCoder(new Request("https://gofarther.dev/api/coder/gloopy/chats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Made" }) }), r.env, {}, { ...r.deps, authUser: async () => ({ id: "u1", email: "me@x.y" }) });
    assert.equal(res.status, 200); assert.equal(r.env.PLAN_ACCOUNT.calls, 0);
    // (What costs something is still stopped.)
    const m = await handleCoder(new Request("https://gofarther.dev/api/coder/projects/gloopy-main/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "x" }) }), r.env, {}, { ...r.deps, authUser: async () => ({ id: "u1", email: "me@x.y" }) });
    assert.equal(m.status, 402);
  } finally { r.stop(); }
});

test("in a team's place the team's own rules hold: this one asks nothing there", async () => {
  const env = planEnv(), ask = (id) => planLock(env, { id, email: "me@x.y" }, new Request("https://gofarther.dev/api/coder/gloopy/chats", { method: "POST", headers: { authorization: "Bearer t" }, body: "{}" }), ["gloopy", "chats"]);
  assert.equal(await ask(newPlace("0123456789ab")), null); assert.equal(env.PLAN_ACCOUNT.calls, 0); assert.equal((await ask("u1")).status, 402); assert.equal(env.PLAN_ACCOUNT.calls, 1, "asked once");
});

test("only what takes something away counts as that: one more word, or the other value, and it does something", () => {
  for (const b of [{ remove: "a" }, { trigger: "t", remove: true }, { trigger: "t", hook: "h", remove: true }, { trigger: "t", enabled: false }, { paused: true }, { pause: "s" }, { on: false }, { on: false, repo: "a/b" }, { off: true }, { disabled: true }, { public: false, share: "p" }, { visibility: "private" }, { role: "", who: "a@b.c" }, { revokeInvite: "t" }, { pauseReplies: "p" }, { pauseReplies: "p", on: true }, { clear: true }, { drop: true, chat: "g" }, { do: "end", chat: "g" }, { action: "remove", id: "w" }]) assert.equal(takesAway(b), true, JSON.stringify(b));
  for (const b of [null, [], "x", {}, { id: "a" }, { remove: "a", add: "b" }, { remove: "" }, { remove: { a: 1 } }, { enabled: true }, { enabled: false, run: true }, { paused: false }, { paused: false, pause: "s" }, { on: true }, { off: false }, { disabled: false }, { public: true }, { visibility: "public" }, { role: "editor", who: "a@b.c" }, { pauseReplies: "p", on: false }, { pauseReplies: "p", share: "q", public: true }, { do: "take" }, { action: "add" }, { limits: {} }, { constructor: "a", remove: "b" }]) assert.equal(takesAway(b), false, JSON.stringify(b));
});

test("a page somebody shares: read without a plan, its own data too; nothing is changed in it or asked from it", async () => {
  const free = (parts, b) => freeWithoutPlan("POST", parts, async () => b), link = "A".repeat(22);
  for (const op of ["get", "list", "query", "version"]) assert.equal(await free(["page-cap", link], { cap: "db", op, args: {} }), true, op);
  for (const op of ["set", "update", "delete", "batch", "call", "approve", "publish", undefined]) assert.equal(await free(["page-cap", link], { cap: "db", op, args: {} }), false, op);
  assert.equal(await free(["page-comments", link], { op: "add", text: "x" }), false); assert.equal(await free(["page-share", link], { public: true }), false); assert.equal(await free(["page-share", link], { public: false }), true); assert.equal(await free(["invite", link], {}), true);
  // (A small file put on a page is never taken for a question to it.)
  const env = planEnv(); assert.equal((await planLock(env, { id: "u1", email: "me@x.y" }, new Request("https://gofarther.dev/api/coder/page-cap/" + link + "?cap=assets&op=upload&name=a.json", { method: "POST", headers: { authorization: "Bearer t" }, body: '{"op":"get"}' }), ["page-cap", link])).status, 402);
});

test("back from another service's sign-in: kept with a plan, dropped without one", async () => {
  const pending = async (r, state, nonce = "n".repeat(22)) => { await r.bucket.put("connectors/pending/" + state + ".json", JSON.stringify({ box: await seal(r.env, { uid: "u1", id: "cabcdefg", side: "mates", verifier: "v", client: { id: "c" }, where: { token: "https://sign.test/token" }, redirect: "https://gofarther.dev/cb", nonce, until: Date.now() + 600000 }) })); };
  for (const state of ["none", "active"]) {
    const r = await world(state), out = []; r.world = async (u) => { if (/sign\.test|github\.com|link\.com|stripe/.test(u)) { out.push(u); return new Response("{}", { status: 400 }); } return null; };
    const visit = async (path, cookie) => (await handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { headers: { cookie } }), r.env, {}, { ...r.deps, authUser: async () => null })).headers.get("location");
    try {
      const st = "s".repeat(32); await pending(r, st);
      assert.match(await visit("connectors/callback?code=k&state=" + st, MCP_COOKIE + "=" + "n".repeat(22)), /\?connector=/);
      const gh = await makeState(r.env, "u1", Date.now(), "g".repeat(22)); assert.match(await visit("github/callback?code=k&state=" + encodeURIComponent(gh), STATE_COOKIE + "=" + "g".repeat(22)), /\?github=failed/);
      assert.deepEqual(out.map((u) => new URL(u).hostname), state === "active" ? ["sign.test", "github.com"] : [], state);
      if (state === "none") assert.equal(r.bucket.m.has("connectors/pending/" + st + ".json"), false, "the sign-in can't be used later either");
      // (One begun in an app goes back to that app, also when the plan ended meanwhile: it stayed on the website in the app's browser.)
      await pending(r, "t".repeat(32), "app_" + "n".repeat(24)); assert.match(await visit("connectors/callback?code=k&state=" + "t".repeat(32), ""), state === "active" ? /^gofarther:\/\/back\?connector=finish&for=mates&code=k/ : /^gofarther:\/\/back\?connector=failed&for=mates$/);
    } finally { r.stop(); }
  }
  // (A payment account, the same.)
  for (const state of ["none", "active"]) {
    const r = await world(state), out = []; Object.assign(r.env, { LINK_CLIENT_ID: "x", LINK_CLIENT_SECRET: "y", LINK_PUBLISHABLE_KEY: "z" }); r.world = async (u) => { out.push(u); return new Response("{}", { status: 400 }); };
    try { const w = await walletStart(r.env, "u1", "link"); assert.ok(w.url, w.error); await handleCoder(new Request("https://gofarther.dev/api/coder/gloopy-pay/callback?code=k&state=" + new URL(w.url).searchParams.get("state"), { headers: { cookie: WALLET_COOKIE + "=" + w.nonce } }), r.env, {}, r.deps); assert.equal(out.length > 0, state === "active"); } finally { r.stop(); }
  }
});

test("the desktop app's own addresses: no connector, saved login, page or picture without a plan; its lists can be read, and Stop reaches the computer", async () => {
  const INSTALL = "0123456789abcdef0123456789abcdef";
  for (const state of ["none", "active"]) {
    const r = await world(state), deps = { authUser: async () => ({ id: "u1", email: "me@x.y" }), coderAllowed, readPermissions: async () => ({}), cloudPaused: true };
    try {
      const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), r.env, deps), cred = (await reg.json()).credential;
      await r.bucket.put("coder/u1/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/a/p", computer: "Mac", computerId: INSTALL })));
      const ask = async (f, path, body) => { const a = await f(new Request("https://gofarther.dev" + path, { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": "local-abc1", "content-type": "application/json" }, body: JSON.stringify(body) }), r.env, deps), d = await a.json().catch(() => ({})); return [a.status, d.plan && d.plan.which]; };
      const no = state === "none" ? [402, "none"] : null, is = (got, what) => (no ? assert.deepEqual(got, no, what) : assert.notEqual(got[0], 402, what));
      is(await ask(L.handleLocalMcp, "/api/coder/mcp", { tool: "mcp__x__y", args: {} }), "a connector's tool"); is(await ask(L.handleLocalMcp, "/api/coder/mcp", { answer: { id: "a" } }), "an app's question answered");
      for (const k of ["list", "skills", "plugins", "mateSkills"]) assert.equal((await ask(L.handleLocalMcp, "/api/coder/mcp", { [k]: true }))[0], 200, k);
      for (const action of ["artifact", "artifact_comments", "mcp_resources", "plugin_install"]) is(await ask(handleLocalEnv, ENV_PATH, { action, op: "list" }), action); assert.equal((await ask(handleLocalEnv, ENV_PATH, { action: "plugin_zip", key: "x" }))[0], 403);
      is(await ask(handleDesktopVault, DESKTOP_VAULT_PATH, { site: "a.com" }), "a saved login");
      is(await ask(handleRemote, REMOTE_PREFIX + "command", { kind: "send", install: INSTALL, chat: "local-abc1", text: "hi" }), "a message from the phone"); assert.notEqual((await ask(handleRemote, REMOTE_PREFIX + "command", { kind: "stop", install: INSTALL, chat: "local-abc1" }))[0], 402);
    } finally { r.stop(); }
  }
});
