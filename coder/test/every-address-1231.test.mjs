// EVERY ADDRESS OF THE WORKER, AND WHO MAY USE IT (2026-12-31). Ana has something everywhere, in Personal and in the team Leo is in. Each address
// (fixtures/addresses.mjs) is asked by somebody not signed in, with a sign-in that isn't right, by another account, by one naming Ana's team, and by
// one who left it: nothing of Ana's is shown to them and nothing of hers is changed. In the team, what is its admin's to do is done for nobody else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filled } from "./fixtures/no-plan-world.mjs";
import addresses, { CHAT, OPEN } from "./fixtures/addresses.mjs";
import { member } from "./plan-fakes.mjs";
import { world } from "./team-fakes.mjs";
import { proofFor } from "../src/coder-auth.mjs";
import worker from "../worker.js";

const src = (f) => readFileSync(new URL("../src/" + f, import.meta.url), "utf8");
const said = (s, re) => [...new Set([...s.matchAll(re)].map((m) => m[1]))];

test("the list holds every address the code names", () => {
  const all = addresses({ chat: "C", mate: "M", tchat: "T", page: "P", link: "L", env: "E", team: "TEAM", uid: "U", dm: "D" }), routes = src("coder-routes.mjs");
  const first = new Set(all.map((x) => x.replace(/^\/api\/coder\//, "").split(/[/?]/)[0]));
  assert.deepEqual(said(routes, /parts\[0\] *=== *"([\w-]+)"/g).filter((w) => !first.has(w)), [], "a new first word: add it to fixtures/addresses.mjs");
  const under = new Set([...CHAT, ...all.filter((x) => x.includes("/projects/C/")).map((x) => x.split("/")[5]), ...all.flatMap((x) => x.split("?")[0].split("/").slice(4))]);
  assert.deepEqual(said(routes, /\b(?:action|parts\[2\]) *=== *"([\w-]+)"/g).filter((w) => !under.has(w)), [], "a new address of a chat: add it to CHAT");
});

test("nobody, another account and somebody who left are shown nothing of Ana's and change nothing of hers", { timeout: 280_000 }, async (t) => {
  const J = await filled({ plans: true }), { w } = J, { env, bucket } = w, log = console.log, broke = [];
  t.after(async () => { console.log = log; await J.end(); });
  env.CODER_TEAMS = "on"; env.CODER_MESSAGES = "on";
  const ana = J.ana, [bob, leo, mia] = ["bob@else.example.com", "leo@shop.example.com", "mia@shop.example.com"].map((e) => J.person(e)), HERS = "ANASOWN", hers = (x) => HERS + "-" + x;
  for (const p of [bob, leo, mia]) await member(env, p.id);
  const must = async (at, body, o) => { const r = await ana.call("POST", at, body, o); assert.ok(r.status < 300, at + ": " + r.status + " " + JSON.stringify(r.d).slice(0, 200)); return r.d; };
  await must("/projects/gloopy-main/logins", { add: { site: "bank.example", username: hers("user"), password: hers("pw") } });
  await must("/projects/gloopy-main/contacts", { add: { name: hers("contact"), email: "contact@x.example", street: hers("street") } });
  const made = await must("/environments", { name: hers("env"), vars: "A=" + hers("var") });
  await must("/projects/" + J.chat.id, { title: hers("title") });
  await must("/projects/" + J.chat.id + "/message", { text: hers("words"), mode: "auto" });
  await must("/memory", { item: "personal", was: "I like tea", text: hers("memory") });
  const page = ((await ana.get("/pages")).d.pages || [])[0];
  const team = await w.team(ana, hers("team")); await w.join(team, ana, leo, { agree: "admin" }); await w.join(team, ana, mia, { agree: "admin" });
  await must("/team/" + team.id + "/remove", { uid: mia.id });
  const dm = (await leo.post("/messages/" + team.id + "/dm", { uid: ana.id })).d.id; await leo.post("/messages/" + team.id + "/send", { chat: dm, text: hers("dm"), nonce: "nonce-1-xx" });
  const inTeam = { team: team.id }, tchat = (await must("/projects", { scratch: true }, inTeam)).project; await must("/projects/" + tchat.id + "/message", { text: hers("team words"), mode: "auto" }, inTeam);
  await J.settle(250);
  const i = { chat: J.chat.id, mate: J.mate.id, tchat: tchat.id, page: page.id, link: (String(page.link || page.url || "").match(/page\/([\w-]{22})/) || [])[1] || "A".repeat(22), env: ((made.environments || []).find((e) => String(e.name).includes(HERS)) || made.environment || {}).id, team: team.id, uid: ana.id, dm };
  for (const [k, v] of Object.entries(i)) assert.ok(v, "no " + k);
  // (One body with every name a route asks for, each with something of Ana's in it.)
  const body = JSON.stringify({ id: i.chat, chat: i.chat, project: i.chat, uid: i.uid, user: i.uid, owner: i.uid, page: i.page, link: i.link, env: i.env, team: i.team, text: "hello", name: "n", title: "t", action: "list", op: "list", repo: "ana/shop", url: "https://a.example/x", code: "123456", state: "x", email: ana.email, answer: "yes", on: true, delete: true, remove: i.chat, confirm: "DELETE", mode: "auto", path: "/a", file: "a.txt", key: "k", value: "v", secret: "s", create: "docs", read: true, archived: true });
  const mine = (k) => k.includes(ana.id) || k.includes(team.place) || k.includes(team.id);
  const ask = async (who, m, path, { proof, team: at = "" } = {}) => {
    const headers = { "content-type": "application/json", origin: "https://other.example" }, later = [];
    if (who) { headers.authorization = "Bearer " + who.token; headers["x-coder-proof"] = proof || (await proofFor(env, "sid-" + who.name)) + (at ? "~" + at : ""); }
    const r = await worker.fetch(new Request("https://gofarther.test" + path, { method: m, headers, ...(m === "GET" ? {} : { body }) }), env, { waitUntil: (p) => later.push(p), passThroughOnException() {} });
    const text = !r.body ? "" : /event-stream/.test(r.headers.get("content-type") || "") ? (r.body.cancel().catch(() => {}), "<stream>") : await r.text();
    await Promise.race([Promise.allSettled(later), new Promise((ok) => setTimeout(ok, 1000))]);
    return { status: r.status, text, cors: r.headers.get("access-control-allow-origin") };
  };
  console.log = (...a) => { const s = a.join(" "); if (/failed: |TypeError|ReferenceError/.test(s)) broke.push(s.slice(0, 300)); };
  const wrong = [], roles = { nobody: [null, {}], "not right": [ana, { proof: "x".repeat(43) }], another: [bob, {}], "another, naming the team": [bob, inTeam], "somebody who left": [mia, inTeam] };
  let asked = 0;
  for (const path of addresses(i)) for (const [role, [who, o]] of Object.entries(roles)) for (const m of who ? ["GET", "POST"] : ["GET", "POST", "PUT", "DELETE"]) {
    const was = new Map([...bucket.m].filter(([k]) => mine(k)).map(([k, v]) => [k, v.v])), n = broke.length, r = await ask(who, m, path, o), at = role + " " + m + " " + path + " " + r.status + ": "; asked++;
    if (r.text.includes(HERS)) wrong.push(at + "shows " + r.text.slice(Math.max(0, r.text.indexOf(HERS) - 60), r.text.indexOf(HERS) + 40));
    for (const [k, v] of was) if (!bucket.m.has(k) || bucket.m.get(k).v !== v) wrong.push(at + "changed " + k);
    for (const k of bucket.m.keys()) if (mine(k) && !was.has(k)) wrong.push(at + "made " + k);
    if (r.status === 500 || broke.length > n) wrong.push(at + "broke " + (broke[n] || ""));
    if (r.cors === "https://other.example") wrong.push(at + "another site may read it");
    if ((role === "nobody" || role === "not right") && r.status < 400 && !OPEN.some((x) => x.test(path))) wrong.push(at + "open to " + role + ": " + r.text.slice(0, 80));
  }
  console.log = log;
  assert.ok(asked > 5000, "asked " + asked);
  assert.deepEqual(wrong, []);
});

test("in a team, what is its admin's to do is done for nobody else", async () => {
  const w = world({ more: { CODER_MESSAGES: "on" } }), [ana, leo, pam, mia, eve, bob] = ["ana", "leo", "pam", "mia", "eve", "bob"].map((n) => w.as(n));
  try {
    const t = await w.team(ana, "Shop"), at = "/team/" + t.id;
    for (const [p, kind] of [[leo, "standard"], [pam, "premium"], [mia, "standard"], [eve, "standard"]]) assert.ok((await w.join(t, ana, p, { agree: "admin", kind })).id, p.name);
    await ana.post(at + "/remove", { uid: eve.id }); await ana.post(at + "/invite", { emails: ["new@shop.test"], kind: "standard", pay: true });
    const id = (await ana.get(at)).d.invites[0].id;
    // (Everything the team's admin sees of it. `left` counts the days of the month down, a little at every look.)
    const all = async () => JSON.stringify([(await ana.get(at)).d, (await ana.get(at + "/shared")).d, (await ana.get(at + "/security")).d, w.stripe.total()], (k, v) => (k === "left" && typeof v === "number" ? 0 : v));
    const acts = { invite: { emails: ["x@shop.test"], kind: "standard", pay: true }, resend: { id, pay: true }, uninvite: { id }, remove: { uid: mia.id }, seat: { uid: mia.id, kind: "premium", pay: true }, seats: { seats: { standard: 9, premium: 2 }, pay: true }, hand: { uid: pam.id }, set: { name: "Other", more: { on: true }, premiumSees: true }, logo: { pic: "data:image/png;base64,iVBORw0KGgo=" }, clear: { uid: mia.id, what: "name" }, wait: { uid: mia.id, until: Date.now() + 1e7 }, perm: { key: "browser", mode: "never" }, connector: { add: { url: "https://mcp.notion.com/mcp", name: "Notion" } }, skill: { add: { name: "s", text: "do" } }, part: { key: "messages", on: false }, delete: { confirm: "Shop" }, checkout: { every: "month" }, portal: {}, cancel: {}, resume: {}, yearly: { pay: true }, undo: {},
      "security/mfa": { on: true }, "security/sso": { on: true }, "security/connect": { xml: "<x/>" }, "security/disconnect": {}, "security/unlink": { uid: mia.id }, "security/reset": { uid: mia.id }, "security/domain": { name: "shop.test" }, "security/domain/check": { name: "shop.test" }, "security/domain/drop": { name: "shop.test" } };
    const named = said(src("team-routes.mjs"), /case "(\w+)"/g).filter((x) => !(x in acts) && !["agree", "ask", "leave"].includes(x)); assert.deepEqual(named, [], "a new thing to do in a team: say here who may");
    const was = await all();
    for (const [who, p] of [["standard", leo], ["premium", pam], ["left", eve], ["stranger", bob]]) {
      for (const [a, b] of Object.entries(acts)) for (const team of ["", t.id]) { const r = await p.post(at + "/" + a, b, { team }); assert.ok(r.status >= 400, who + " " + a + ": " + r.status + " " + JSON.stringify(r.d).slice(0, 120)); }
      for (const g of ["/usage", "/bills", ...(p === pam ? [] : ["/person?uid=" + mia.id]), "/read?uid=" + mia.id + "&chat=x", "/talks?uid=" + mia.id, "/security"]) assert.ok((await p.get(at + g)).status >= 400, who + " " + g);
      assert.equal(await all(), was, who);
    }
    // (And the admin's own word does count.)
    assert.equal((await ana.post(at + "/set", { name: "Other" })).status, 200); assert.notEqual(await all(), was);
  } finally { w.end(); }
});
