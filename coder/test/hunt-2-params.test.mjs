// EVERY ROUTE A SIGNED-IN PERSON CAN CALL, with nothing, with what is not JSON, and with every field empty, of the wrong kind, huge or oddly
// named: always an answer in words, never a crash, and nothing of the Worker itself changed. And a command for Mate's computer at its limit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleCoder } from "../src/coder-routes.mjs";
import { fakeBucket, ANA } from "./hunt-2-fake.mjs";
import { rig } from "./fixtures/mate-rig.mjs";

const BODIES = [undefined, "", "{", "null", "[]", "5", '"x"', "true"];
const VALUES = [null, "", 0, -1, true, [], {}, "x", "__proto__", "x".repeat(70_000), ["__proto__"], [null], { a: { b: null } }, "\u0000\u202e", "%zz"];
const QUERIES = ["", "__proto__", "..%2f..", "%00", "x".repeat(3000)];
const ROUTES = {
  settings: ["prefs"], "tool-choices": ["id", "value", "list"], permissions: ["repo", "chat", "add", "remove", "on"], profile: ["name"], "profile/photo": [],
  "push/subscribe": ["native", "token", "endpoint", "keys"], "push/unsubscribe": ["endpoint"], "push/settings": ["decides"], "push/away": ["id"],
  connectors: ["name", "url", "clientId", "scopes"], "connectors/settings": ["allOff"], "connectors/finish": ["state", "code"], "connectors/cabcdef1": ["name", "url"], "connectors/cabcdef1/perms": ["tool", "perm"],
  "github/finish": ["state", "code"], "github/disconnect": [], "gh-auto": ["repo", "on"], "review/settings": ["repo", "runs"], environments: ["name", "varsText", "script", "network"], "personal-workflows": ["name", "text", "remove"],
  schedules: ["remove", "chat", "task", "cron"], memory: ["text"], pages: ["id", "remove", "rename", "star"], feedback: ["title", "details"], plugins: ["add", "remove"], skills: ["name", "text", "remove"], marketplace: ["add"],
  projects: ["where", "repo", "computerId", "folder", "cid", "mode"], activity: [], "page-watches": ["id"], "page-inbox": ["id"], gloopy: [], "gloopy/chats": ["name", "look", "job"], "gloopy/notes": ["notes"], "gloopy/groups": ["name", "members"], "gloopy/share": ["chat", "skills"],
};
async function sweep(go, routes) {
  let n = 0;
  for (const [path, fields] of Object.entries(routes)) for (const method of ["GET", "POST", "DELETE", "PUT"]) {
    const tries = method === "GET" ? ["id", "chat", "repo", "since", "page"].flatMap((q) => QUERIES.map((v) => [path + "?" + q + "=" + v])) : [...BODIES.map((b) => [path, b]), ...fields.flatMap((f) => VALUES.map((v) => [path, JSON.stringify({ [f]: v })]))];
    for (const [p, body] of tries) {
      const res = await go(p, method, body), said = method + " " + p.slice(0, 60) + " " + String(body).slice(0, 60);
      assert.ok([200, 201, 202, 304, 400, 401, 403, 404, 405, 409, 413, 415, 429, 502, 503].includes(res.status), said + " → " + res.status);
      if (res.status >= 400) assert.ok(JSON.parse(await res.text()).error, said + " says why"); else await res.body?.cancel();
      n++;
    }
  }
  assert.deepEqual(Object.keys(Object.prototype), []); assert.equal({}.by, undefined);
  return n;
}
const ask = (p, method, body, headers = {}) => new Request("https://gofarther.dev/api/coder/" + p, { method, headers: { authorization: "Bearer ok", "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body }) });

test("the account's routes, and a chat's kept on a computer", async () => {
  const env = { CODER_ON: "on", CODER_BUCKET: fakeBucket(), CODER_USERS: "everyone", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", APP_ORIGIN: "https://gofarther.dev", GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", GITHUB_APP_SLUG: "s" };
  const deps = { authUser: async () => ANA, fetchFn: async () => new Response("{}", { status: 404 }), container: () => ({ fetch: async () => Response.json({ error: "none" }, { status: 503 }) }), cloudPaused: true };
  const go = (p, method, body) => handleCoder(ask(p, method, body), env, { waitUntil() {} }, deps);
  const made = await (await go("projects", "POST", JSON.stringify({ where: "local", computer: "c", computerId: "a".repeat(32), folder: "/home/a/x" }))).json();
  const chat = Object.fromEntries(["/share", "/archive", "/kept", "/message", "/files", "/state"].map((a) => ["projects/" + made.project.id + a, ["archived", "visibility", "snapshot", "text", "events", "images"]]));
  assert.ok((await sweep(go, { ...ROUTES, ...chat })) > 3000);
});
test("Mate's routes, and a command for its computer exactly at its limit, one over, far over", async () => {
  const r = await rig();
  try {
    await r.json("gloopy");
    const go = (p, method, body) => handleCoder(ask("projects/gloopy-main/" + p, method, body, { "x-user": "u1" }), r.env, { waitUntil() {} }, r.deps);
    await sweep(go, { approve: ["decision", "id"], key: ["id"], card: ["number"], schedules: ["add", "edit", "remove", "pause", "run"], permissions: ["set", "plugin"], rules: ["add", "change", "remove"], webhooks: ["reveal", "remove"], cards: ["add", "edit", "scan"], contacts: ["add", "edit"], logins: ["add", "edit", "import"], react: ["emoji", "at"], files: ["remove"] });
    const run = async (n) => { const x = await go("screen", "POST", JSON.stringify({ command: "echo " + "x".repeat(n - 5) })); return [x.status, String((await x.json()).error || "")]; };
    for (const n of [6, 1999, 2000]) assert.doesNotMatch((await run(n))[1], /too long|2000 characters/);
    for (const n of [2001, 1e6]) { const [status, why] = await run(n); assert.equal(status, 400); assert.match(why, /too long: 2,000 characters at most/); }
  } finally { r.stop(); }
});
