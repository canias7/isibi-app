// ARCHIVE, "FINISHED" NOTIFICATIONS AND SEVERAL REPOSITORIES ON THE PAGE, FOR CLOUD CHATS (2026-12-24): how it runs is in
// fixtures/cloud-rest-page.mjs. Auto-fix on each pull request's line (CR6): cloud-autofix-page-1224.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { say, run, put } from "./fixtures/cloud-rig.mjs";
import { open, skip, shot, EVERY, may, does, each, browser } from "./fixtures/cloud-rest-page.mjs";

test("CR1 archive from the chat's own menu and from its row; the Archived list; an archived chat is read, not written to, until Unarchive", skip, each(EVERY, async (r, where, dark) => {
  const ids = []; for (const t of ["Plan the spring sale", "Write the shop's news"]) { const id = await r.scratch(); does(r, [], "Here it is."); await r.send(id, t); await r.until(id); await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), title: t }); ids.push(id); }
  const o = await open(r, { where, dark }), { p } = o;
  // From the open chat's ⋯, while it works: it stops, and a new chat opens.
  r.hold = () => true; await r.send(ids[0], "more"); await r.gate(1);
  await o.openChat(ids[0]); await p.click(o.phone ? "#gfApp #cdPhMore" : "#cdChatMore"); assert.match(await o.text(o.phone ? ".ph-sheet" : ".cd-title-menu"), /Rename[\s\S]*Archive[\s\S]*Delete/); await shot(o, "archive-1-chat-menu");
  // (Each row has its small sign, in the desktop app too, where the phone's own code isn't. 2027-01-01.)
  if (!o.phone) assert.deepEqual(await p.$$eval(".cd-title-menu [role=menuitem]", (l) => l.filter((b) => !b.querySelector("svg")).map((b) => b.textContent)), []);
  setTimeout(() => r.open(), 300); if (o.phone) { await o.line("Archive"); await p.waitForFunction(() => window.gfPhoneUI.listOpen()); } else { await p.click(".cd-title-menu [data-archive]"); await p.waitForSelector("#cdNlIn"); }
  await p.waitForFunction(() => /Archived \(1\)/.test((document.querySelector("#cdSideArchived") || {}).textContent || ""));
  assert.ok(r.meta(ids[0]).archived); assert.notEqual(r.meta(ids[0]).status, "running", "its work is stopped");
  // From the other one's row.
  await o.side(true); const row = '.gf-item[data-chat="' + ids[1] + '"]'; if (!o.phone) await p.hover(row).catch(() => {});
  if (o.phone) { await p.evaluate((x) => document.querySelector(x + " .gf-more").click(), row); await p.waitForTimeout(300); await shot(o, "archive-2-row-menu"); await o.line("Archive"); }
  else { await p.click('.gf-more[data-more="' + ids[1] + '"]').catch(async () => p.click(row + " .gf-more")); await p.waitForSelector('[data-archive="' + ids[1] + '"]'); await shot(o, "archive-2-row-menu");
  await p.click('[data-archive="' + ids[1] + '"]'); }
  await p.waitForFunction(() => /Archived \(2\)/.test((document.querySelector("#cdSideArchived") || {}).textContent || ""));
  await p.click("#cdSideArchived"); await p.waitForSelector('.gf-item[data-chat="' + ids[1] + '"]'); await shot(o, "archive-3-list");
  // Read, not written to.
  await p.waitForSelector('.gf-item[data-chat="' + ids[1] + '"]', { state: "attached", timeout: 15000 }); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), ids[1]); await p.waitForSelector("#cdArchived"); await o.side(false);
  assert.match(await o.text("#cdArchived"), /This chat is archived\. Unarchive it to send a message\./); assert.equal(await p.$("#cdIn"), null); assert.match(await o.text("#cdLog"), /Here it is/); assert.deepEqual(await o.outside(), []); await shot(o, "archive-4-open");
  await p.click("#cdArchived [data-unarchive]"); await p.waitForSelector("#cdIn"); assert.equal(r.meta(ids[1]).archived, undefined); await shot(o, "archive-5-back");
  await p.fill("#cdIn", "Go on"); await p.press("#cdIn", "Enter"); await p.waitForFunction(() => (document.querySelector("#cdLog").innerText.match(/Here it is|Done/g) || []).length > 1);
  // The archived row's own menu.
  await o.side(true); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"] .gf-more, .gf-more[data-more="' + i + '"]').click(), ids[0]); await p.waitForSelector(o.phone ? ".ph-sheet" : '.gf-rowmenu [data-unarchive="' + ids[0] + '"], [role=menu] [data-unarchive="' + ids[0] + '"]'); await shot(o, "archive-6-archived-row-menu");
  if (o.phone) await o.line("Unarchive"); else await p.click('[role=menuitem][data-unarchive="' + ids[0] + '"]'); await p.waitForFunction(() => !document.querySelector("#cdSideArchived")); assert.equal(r.meta(ids[0]).archived, undefined);
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

test("CR2 the desktop app: a cloud chat not on screen that finishes, or waits for a yes, is told once, with the dot in the list; a click opens it; the switch off tells nothing", skip, each([["desktop", false]], async (r, where, dark) => {
  const [a, b] = [await r.scratch(), await r.scratch()]; does(r, [], "First."); for (const [id, t] of [[a, "Fix the cart"], [b, "Sort the photos"]]) { await r.send(id, t); await r.until(id); await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), title: t }); }
  const o = await open(r, { where, dark }), { p } = o, told = () => p.evaluate(() => window.__shown.map((n) => n.title + " | " + n.o.body));
  await o.openChat(b); await p.waitForTimeout(900); assert.deepEqual(await told(), [], "nothing old is told as the app opens");
  does(r, [], "The total is right now."); r.hold = (id) => id === a; await r.send(a, "and the tax"); await r.gate(1); await p.waitForTimeout(500); r.open();
  await p.waitForFunction(() => window.__shown.length > 0); await p.waitForTimeout(1200);
  assert.deepEqual(await told(), ["Coder finished · Fix the cart | The total is right now."]);
  // Waiting for a yes: told, and the dot says so.
  let n = 0; r.answer = () => (n++ ? say("ok") : run("npm publish")); await r.send(a, "publish it");
  await p.waitForFunction(() => window.__shown.length > 1); assert.match((await told())[1], /Coder needs your OK · Fix the cart \| Run: Runs it/);
  await p.waitForFunction((i) => /Waiting for you/.test(document.querySelector('.gf-item[data-chat="' + i + '"]').outerHTML + (document.querySelector('.gf-item[data-chat="' + i + '"]').parentElement || {}).outerHTML), a); await shot(o, "notify-1-waiting-dot");
  await p.evaluate(() => window.__shown[1].onclick()); await p.waitForFunction(() => /npm publish/.test(document.querySelector("#cdLog, .cd-composewrap").ownerDocument.body.innerText)); await shot(o, "notify-2-opened");
  // "When a job finishes" off: a finish is not told.
  r.answer = () => say("ok"); await r.json("projects/" + a + "/stop", { method: "POST", body: {} }); await r.until(a); await r.json("push/settings", { method: "POST", body: { decides: false } });
  await p.reload({ waitUntil: "domcontentloaded" }); await o.openChat(b); await p.waitForTimeout(800); r.hold = (id) => id === a; await r.send(a, "once more"); await r.gate(1); await p.waitForTimeout(500); r.open(); await r.until(a); await p.waitForTimeout(1200); assert.deepEqual(await told(), []);
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

test("CR3 Settings: the two switches and this device's own, on the website, the phone and the desktop app", skip, each([...EVERY, ["app", false]], async (r, where, dark) => {
  await r.scratch(); const o = await open(r, { where, dark }), { p } = o;
  await p.evaluate(() => window.CoderView && window.CoderView.settings ? window.CoderView.settings("notifications") : null).catch(() => null);
  if (!(await p.$("#cdSetPush, #cdPushHere, .cd-set-push"))) await p.goto("https://gofarther.test/settings/notifications", { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => /finished while you weren’t looking at it/.test(document.body.innerText));
  const t = await p.evaluate(() => { const e = [...document.querySelectorAll("*")].filter((x) => /finished while you weren’t looking at it/.test(x.textContent)).at(-1); e.scrollIntoView({ block: "center" }); return document.body.innerText; });
  assert.match(t, /On for this (computer|phone)|this (computer|phone)/); // ("app" is one from before 1.1; the newer ones: phone-app-page-1225, PA8)
  assert.equal(await p.evaluate(() => [...document.querySelectorAll("#gfApp input[type=checkbox]")].filter((x) => !x.classList.contains("cd-switch")).length), 0, "sliding switches only"); if (where === "app") assert.match(t, /The phone app can’t show notifications yet\. To get them on this phone, open gofarther\.dev in its browser/); await shot(o, "notify-3-settings");
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

for (const place of EVERY) test("CR4 (" + place[0] + (place[1] ? ", dark" : "") + ") several repositories: picked on the new chat's screen with a branch each, shown under the box, their changes and pull requests one by one, one added and one taken out", skip, each([place], async (r, where, dark) => {
  await r.scratch(); const o = await open(r, { where, dark }), { p } = o, pick = async (n) => { await p.waitForSelector('[data-cl-repo="' + n + '"]'); await p.click('[data-cl-repo="' + n + '"]'); };
  for (const n of ["ana/shop"]) await may(r, "", n);
  await o.newChat(); await pick("ana/shop"); await p.waitForSelector("#cdClAdd"); assert.deepEqual(await o.outside(), []); await shot(o, "repos-1-one-picked");
  await p.click("#cdClAdd"); await p.waitForSelector("#cdNlRepoList"); assert.equal(await p.getAttribute('[data-cl-repo="ana/shop"]', "aria-pressed"), "true"); await shot(o, "repos-2-add"); await pick("ana/web");
  await p.click("#cdClAdd"); await pick("ana/api"); await p.waitForFunction(() => /trunk/.test((document.querySelector('[data-cl-mbranch="1"]') || {}).textContent || ""));
  await p.click('[data-cl-mbranch="0"]'); await p.waitForSelector('.cd-cl-mmenu [data-cl-branch="next"]'); assert.deepEqual(await o.outside(), []); await shot(o, "repos-3-branch"); await p.click('[data-cl-branch="next"]');
  assert.match(await o.text('[data-cl-mbranch="0"]'), /next/); // (On a phone the row under the box is in "Chat settings", 2026-12-30.)
  const sheet = async (to) => { await p.click("#gfApp .cd-compose textarea, #cdNlIn"); await p.click("[data-cb-open]"); await p.waitForSelector(".cs"); if (to) await p.click('.cs [data-to="' + to + '"]'); }, shut = async () => { while (await p.$(".cs")) { await p.click(".cs-back"); await p.waitForTimeout(250); } }, phone = o.phone;
  if (phone) { await sheet(); assert.match(await o.text('.cs [data-to="repo"]'), /ana\/shop \+2/); } assert.match(await o.text(phone ? '.cs [data-to="branch"]' : "#cdClBranch"), /main/, "the first one's stays"); if (phone) await shut(); await shot(o, "repos-4-three-picked");
  let id = ""; r.answer = (q, c) => { id = c; const k = r.seen.filter((x) => x.chat === c).length; return [run("echo '// tax' >> a.txt"), run("echo 'Prices with tax' >> ../" + c + "-x1/README.md"), say("Added the tax line to the shop and the website.")][Math.min(k, 3) - 1]; };
  await p.fill("#cdNlIn", "Show prices with tax"); await p.press("#cdNlIn", "Enter"); await p.waitForFunction(() => /Added the tax line/.test(document.querySelector("#gfApp").innerText)); await p.waitForFunction(() => document.querySelectorAll(".cd-cpr").length === 2);
  assert.deepEqual(r.meta(id).repos, [{ repo: "ana/web", base: "next" }, { repo: "ana/api", base: "trunk" }]);
  if (phone) await sheet("repo"); const line = (await o.text(phone ? ".cs-in" : "#cdChatRepos")).replace(/\s+/g, " "); assert.match(line, new RegExp("ana/shop")); assert.match(line, /ana\/web/); assert.match(line, /ana\/api/); assert.deepEqual(await o.outside(), []); await shot(o, "repos-5-chat"); if (phone) await shut();
  // See changes, one repository at a time.
  await o.changes(); await p.waitForSelector('.cd-file[data-path="a.txt"]'); await p.selectOption("#cdChRepo", "ana/web"); await p.waitForSelector('.cd-file[data-path="README.md"]'); assert.match(await p.innerText("#cdCompare"), /next \(base\)/); assert.ok(await p.evaluate(() => { const e = document.querySelector(".cd-compare"); return e.scrollWidth <= e.clientWidth; }), "the bar's choices fit"); await p.click(".cd-file summary"); await shot(o, "repos-6-changes"); await o.changes();
  // A pull request in one, then in the first.
  await p.click('[data-cpr-make="ana/web"]'); await p.waitForFunction(() => /Pull request #20/.test((document.querySelector('[data-cpr="ana/web"]') || {}).innerText || "")); await p.click("#cdCprMake"); await p.waitForFunction(() => /Pull request #21/.test(document.querySelector("#cdCpr").innerText));
  assert.deepEqual(r.g.made.map((x) => [x.repo, x.base]), [["ana/web", "next"], ["ana/shop", "main"]]); await p.waitForFunction(() => document.querySelectorAll(".cd-cpr-ok").length === 2); await shot(o, "repos-7-pull-requests");
  // One taken out, another added from a branch.
  if (phone) {
    await sheet("repo"); await p.click('.cs [data-out="ana/api"]'); await p.waitForFunction(() => !document.querySelector('.cs [data-out="ana/api"]')); assert.match(await p.textContent("#cdLog"), /Took ana\/api out of this chat/);
    await p.click('.cs [data-to="add"]'); await p.waitForSelector('.cs [data-in="ana/api"]'); assert.equal(await p.$('.cs [data-in="ana/web"]'), null, "not one that is in it"); await shot(o, "repos-8-add-menu");
    await p.fill(".cs [data-q]", "github.com/bob/tools"); await p.waitForSelector('.cs [data-in="bob/tools"]'); await p.fill(".cs [data-q]", "api"); await p.click('.cs [data-of="ana/api"]'); await p.waitForSelector('.cs [data-from="next"]'); await shot(o, "repos-9-add-branch"); await p.click('.cs [data-from="next"]');
    await p.waitForSelector('.cs [data-out="ana/api"]'); assert.equal(r.meta(id).repos[1].base, "next"); await shot(o, "repos-10-added"); await shut();
    r.hold = () => true; await p.fill("#cdIn", "And the footer"); await p.press("#cdIn", "Enter"); await r.gate(1); await sheet("repo"); await p.waitForSelector('.cs [data-to="add"]:disabled'); assert.ok(await p.$('.cs [data-out="ana/web"]:disabled')); r.open();
    assert.deepEqual(o.errors, []); return o.ctx.close();
  }
  await p.click('[data-repo-out="ana/api"]'); await p.waitForFunction(() => !document.querySelector('[data-chat-repo="ana/api"]')); assert.match(await o.text("#cdLog"), /Took ana\/api out of this chat/);
  await p.click("#cdRepoAdd"); await p.waitForSelector('[data-repo-in="ana/api"]'); assert.equal(await p.$('[data-repo-in="ana/web"]'), null, "not one that is in it"); assert.deepEqual(await o.outside(), []); await shot(o, "repos-8-add-menu");
  await p.fill("#cdRepoQ", "github.com/bob/tools"); await p.waitForSelector('[data-repo-in="bob/tools"]'); await p.fill("#cdRepoQ", "api"); await p.click('[data-repo-br="ana/api"]'); await p.waitForSelector('[data-repo-from="next"]'); await shot(o, "repos-9-add-branch"); await p.click('[data-repo-from="next"]');
  await p.waitForSelector('[data-chat-repo="ana/api"]'); assert.equal(r.meta(id).repos[1].base, "next"); await shot(o, "repos-10-added");
  // While Coder works, they stay as they are.
  r.hold = () => true; await p.fill("#cdIn", "And the footer"); await p.press("#cdIn", "Enter"); await r.gate(1); await p.waitForSelector("#cdRepoAdd:disabled"); assert.ok(await p.$('[data-repo-out="ana/web"]:disabled')); r.open();
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

test("CR5 what the server refuses is said where it was asked, and nothing changes", skip, each([["web", false]], async (r, where) => {
  const id = (await r.json("projects", { method: "POST", body: { repo: "ana/shop" } })).project.id; does(r, []); await r.send(id, "hi"); await r.until(id);
  const o = await open(r, { where }), { p } = o; await o.openChat(id); await p.click("#cdRepoAdd"); await p.fill("#cdRepoQ", "eve/none"); await p.click('[data-repo-in="eve/none"]'); await p.waitForSelector(".cd-repo-err");
  assert.match(await o.text(".cd-repo-err"), /GitHub shows you no repository named eve\/none/); assert.equal(r.meta(id).repos, undefined); await shot(o, "repos-11-refused");
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));
