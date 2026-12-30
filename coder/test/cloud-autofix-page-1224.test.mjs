// AUTO-FIX ON EACH PULL REQUEST'S OWN LINE, FOR A CLOUD CHAT OF SEVERAL REPOSITORIES (2026-12-24): how it runs is in
// fixtures/cloud-rest-page.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { say, put } from "./fixtures/cloud-rig.mjs";
import { open, skip, shot, EVERY, does, each } from "./fixtures/cloud-rest-page.mjs";

for (const place of EVERY) test("CR6 (" + place[0] + (place[1] ? ", dark" : "") + ") Auto-fix: a sliding switch on each pull request's own line, none on a read-only one; each fixed, tired and stopped by itself; one asked for in the chat brings its repository", skip, each([place], async (r, where, dark) => {
  const g = r.g, id = (await r.json("projects", { method: "POST", body: { repo: "ana/shop", repos: [{ repo: "ana/web" }, { repo: "bob/tools" }] } })).project.id, sw = '[data-cpr-fix="ana/web"]';
  await put(r, "coder/u1/rules/ana__shop.json", { allow: ["Bash", "Edit", "mcp__github__auto_fix"] });
  does(r, ["echo '// tax' >> a.txt", "echo tax > ../" + id + "-x1/tax.txt"], "Added the tax line to the shop and the website."); await r.send(id, "Show prices with tax"); await r.until(id);
  for (const repo of ["ana/shop", "ana/web"]) await r.json("projects/" + id + "/pr", { method: "POST", body: { repo } });
  const o = await open(r, { where, dark }), { p } = o; await o.openChat(id); await p.waitForSelector(sw);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".cd-cpr .cd-switch[role=switch]")].map((x) => [x.getAttribute("aria-label"), x.checked])), [["Auto-fix in ana/shop", false], ["Auto-fix in ana/web", false]]); await shot(o, "autofix-1-off");
  await p.click(sw); await p.waitForFunction((s) => { const x = document.querySelector(s); return x.checked && !x.disabled; }, sw); assert.equal(await p.isChecked("#cdCprFix"), false); assert.deepEqual([r.meta(id).fixes["ana/web"].on, r.meta(id).autofix], [true, undefined]); await shot(o, "autofix-2-one-on");
  // Its check fails: fixed in this chat, on its own.
  does(r, ["echo fixed > ../" + id + "-x1/fix.txt"], "The build failed because tax.txt had no total. I added it and pushed the fix."); await g.fails("ana/web", 21, "build"); await r.tick(); await r.settle();
  await p.waitForFunction(() => /I added it and pushed the fix/.test(document.querySelector("#cdLog").innerText)); assert.match(await o.text("#cdLog"), /Auto-fix #21 in ana\/web: The check "build" failed/); assert.deepEqual(await o.outside(), []); await shot(o, "autofix-3-fixed");
  // Three in a row: said on its line only.
  await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), fixes: { "ana/web": { on: true, tries: 3 } } }); await p.reload({ waitUntil: "domcontentloaded" }); await o.openChat(id); await p.waitForSelector(".cd-cpr-note"); assert.deepEqual(await p.$$eval(".cd-cpr-note", (x) => x.map((y) => y.textContent)), ["Auto-fix stopped after 3 tries in ana/web. Send a message here and it can try again."]); await shot(o, "autofix-4-three-tries");
  // An existing pull request's address pasted in the chat: its repository joins, on that branch; then one is told to stop.
  g.pull("ana/api", 41, "next"); const use = (args) => say("", [{ id: "f" + Math.random().toString(36).slice(2), type: "function", function: { name: "auto_fix", arguments: JSON.stringify(args) } }]); let left = [use({ pr: "https://github.com/ana/api/pull/41" })]; r.answer = () => left.shift() || say("I’m watching ana/api #41 now, and I’ll fix what fails there.");
  if (r.meta(id).repos.length > 2) { await p.click('[data-repo-out="bob/tools"]'); await p.waitForFunction(() => !document.querySelector('[data-chat-repo="bob/tools"]')); }
  await p.fill("#cdIn", "https://github.com/ana/api/pull/41 auto-fix it"); await p.press("#cdIn", "Enter"); await p.waitForSelector('[data-cpr-fix="ana/api"]'); assert.equal(await p.isChecked('[data-cpr-fix="ana/api"]'), true); // (On a phone the chat's repositories are in "Chat settings", 2026-12-30.)
  if (o.phone) { await p.click("#gfApp .cd-compose textarea"); await p.click("[data-cb-open]"); await p.click('.cs [data-to="repo"]'); assert.match((await o.text(".cs-in")).replace(/\s+/g, " "), /ana\/api ?[^/]*next/); while (await p.$(".cs")) { await p.click(".cs-back"); await p.waitForTimeout(250); } } else assert.match(await o.text('[data-chat-repo="ana/api"]'), /next/);
  assert.deepEqual(await o.outside(), []); await shot(o, "autofix-5-asked-in-chat");
  left = [use({ pr: "21", on: false })]; await p.fill("#cdIn", "Stop watching the website’s pull request"); await p.press("#cdIn", "Enter"); await p.waitForFunction((s) => document.querySelector(s) && !document.querySelector(s).checked, sw); assert.equal(await p.isChecked('[data-cpr-fix="ana/api"]'), true);
  // Merged: its line has no switch any more, the others keep theirs.
  await g.closes("ana/api", 41); await p.reload({ waitUntil: "domcontentloaded" }); await o.openChat(id); await p.waitForFunction(() => /Merged/.test((document.querySelector('[data-cpr="ana/api"]') || {}).innerText || "")); assert.equal(await p.$('[data-cpr-fix="ana/api"]'), null); assert.ok(await p.$(sw)); await shot(o, "autofix-6-merged");
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));
