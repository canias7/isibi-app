// THE ARTIFACT TOOL GIVEN A PAGE'S OWN LINK (2026-12-26): it is the url every publish answers with, so everything works with it.
import test from "node:test";
import assert from "node:assert/strict";
import { site } from "./pages-harness-1222.mjs";
const R = await import("../container/coder-resources.mjs");
const { artifactNow } = await import("../src/coder-artifacts.mjs");
const html = (b) => "<!doctype html><html><head><title>T</title></head><body>" + b + "</body></html>";
const on = (name, fn) => test(name, { timeout: 60_000 }, async () => { const s = await site(); try { await fn(s); } finally { await s.close(); } });
function tool(s, who, files) {
  const out = [];
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { chatId: "c-" + who, envApi: (b) => artifactNow(s.env, s.bucket, s.people[who].id, { kind: "coder" }, b, { chat: "chat-" + who }) }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file: " + p }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true, modeNow: () => "default", askOwner: async () => ({ choice: "yes" }), noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: () => "asked",
    approved: new Set(), seen: new Map(), readsOk: new Set(), netMode: () => "trusted", writeFile: async (p, c) => { files[p] = c; return {}; },
  };
  let n = 0;
  const call = async (args) => { const from = out.length; await R.resourceToolCall({ id: "t" + ++n, name: "artifact", args }, h); const r = out.slice(from).find((x) => x.type === "result"); return { code: r.code, output: String(r.output || r.text || ""), page: out.slice(from).find((x) => x.type === "page") }; };
  return { call, urlOf: (r) => JSON.parse(r.output.split("\n").pop()).url };
}

on("BL1 an update sent to the link a publish answered with never writes over what changed since", async (s) => {
  const files = { "a.html": html("one") }, t = tool(s, "ana", files), url = t.urlOf(await t.call({ file_path: "a.html", icon: "doc" }));
  assert.match(url, /\/page\/[A-Za-z0-9]{22}$/);
  const id = (await (await s.person("ana")).api("/pages")).data.pages[0].id;
  await artifactNow(s.env, s.bucket, s.people.ana.id, null, { op: "publish", id, title: "T", html: html("saved on the page"), base: 1, fromPage: true }, { chat: "page-x" });
  files["a.html"] = html("two");
  const r = await t.call({ file_path: "a.html", url });
  assert.equal(r.code, 1); assert.match(r.output, /saved on the page/);
  files["a.html"] = html("merged");
  assert.equal((await t.call({ file_path: "a.html", url })).code, 0);
});

on("BL2 every action takes the page's link: pin, unpin, an older version, one file, its files and assets, uploads, copies, open, delete", async (s) => {
  const files = { "a.html": html("one"), "s.css": "body{}", "n.txt": "note" }, t = tool(s, "ana", files), url = t.urlOf(await t.call({ file_path: "a.html", icon: "doc", files: { "s.css": "s.css" } }));
  const ok = async (args, re) => { const r = await t.call(args); assert.equal(r.code, 0, JSON.stringify(args) + " " + r.output); if (re) assert.match(r.output, re); return r; };
  await ok({ action: "pin", url }); await ok({ action: "unpin", url });
  await ok({ action: "read", url, ver: 1 }, /one/); await ok({ action: "read", url, path: "s.css" }, /body\{\}/);
  await ok({ action: "list", scope: "files", url }, /s\.css/);
  await ok({ file_path: "n.txt", url, asset: true }, /"id"/);
  const asset = /[0-9a-f]{32}/.exec((await ok({ action: "list", scope: "assets", url })).output)[0];
  const other = t.urlOf(await t.call({ file_path: "a.html", icon: "doc" }));
  await ok({ url: other, asset: true, from_url: url, asset_ids: [asset] });
  assert.match((await ok({ action: "open", url })).page.id, /^p[a-z0-9]{10}$/);
  await ok({ action: "delete", url, path: asset }); await ok({ action: "delete", url }, /Deleted/);
});

on("BL3 a page made from a type is updated by its link, by its owner and by an editor", async (s) => {
  const files = { "d.json": JSON.stringify({ title: "Doc", markdown: "# One" }) }, t = tool(s, "ana", files), url = t.urlOf(await t.call({ type_url: "coder:type/docs", file_path: "d.json", icon: "doc" }));
  files["d.json"] = JSON.stringify({ title: "Doc", markdown: "# Two" });
  let r = await t.call({ file_path: "d.json", url }); assert.equal(r.code, 0, r.output); assert.match(r.output, /"version":2/);
  await (await s.person("ana")).api("/page-share/" + url.split("/page/")[1], { who: "bo@example.com", role: "editor" });
  const b = tool(s, "bo", files); await b.call({ action: "read", url });
  files["d.json"] = JSON.stringify({ title: "Doc", markdown: "# Three" });
  r = await b.call({ file_path: "d.json", url }); assert.equal(r.code, 0, r.output);
  assert.equal((await (await s.person("ana")).api("/pages")).data.pages.length, 1);
});

on("BL4 someone else's page by its link: an editor reads its files; pinning it and uploading to it stay its owner's", async (s) => {
  const files = { "a.html": html("one"), "s.css": "body{}", "n.txt": "note" }, t = tool(s, "ana", files), url = t.urlOf(await t.call({ file_path: "a.html", icon: "doc", files: { "s.css": "s.css" } }));
  await (await s.person("ana")).api("/page-share/" + url.split("/page/")[1], { who: "bo@example.com", role: "editor" });
  const b = tool(s, "bo", files);
  for (const a of [{ action: "read", url, path: "s.css" }, { action: "read", url, ver: 1 }, { action: "list", scope: "files", url }]) { const r = await b.call(a); assert.equal(r.code, 0, JSON.stringify(a) + " " + r.output); }
  const r = await b.call({ action: "pin", url }); assert.equal(r.code, 1); assert.match(r.output, /only the page's owner/);
  const u = await b.call({ file_path: "n.txt", url, asset: true }); assert.equal(u.code, 1); assert.match(u.output, /only the page's owner can change the files/);
});
