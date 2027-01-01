// FIXES FROM THE LIVE TEST OF 2026-12-01 (test account on gofarther.dev). Stand-ins only: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const S = await import("../container/server.mjs");
const P = await import("../src/coder-page.mjs");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const frameJs = readFileSync(new URL("../public/page-frame.js", import.meta.url), "utf8");

// A. A background helper's card, still open when Coder's reply ended, was answered "No answer" at once (deps.ask returns null
// once t.over is set, and /answer refuses a turn that is no longer running). Claude Code: "When a background subagent reaches a
// tool call that needs permission, Claude Code surfaces the prompt in your main session ... Approve to let the subagent continue".
test("LB1 the turn's end waits while a helper's card is open, and stops waiting on the owner's answer or Stop", async () => {
  const t = { askingAll: new Set(["p1abc", "p2def"]), stop: false };
  let over = false;
  const end = S.asksSettled(t, 5).then(() => { over = true; });
  await new Promise((ok) => setTimeout(ok, 30));
  assert.equal(over, false, "still open while both cards wait");
  t.askingAll.delete("p1abc");
  await new Promise((ok) => setTimeout(ok, 30));
  assert.equal(over, false, "the second helper's card still waits");
  t.askingAll.delete("p2def");
  await end;
  assert.equal(over, true);
  // Stop ends the wait (its asks answer "stop" themselves).
  const t2 = { askingAll: new Set(["p3"]), stop: false };
  const e2 = S.asksSettled(t2, 5);
  t2.stop = true;
  await e2;
  // No card: no wait.
  await S.asksSettled({ askingAll: new Set(), stop: false }, 5);
  await S.asksSettled({ stop: false }, 5);
});
test("LB2 the turn marks itself over only after its helpers' cards settled", () => {
  assert.match(server, /\.finally\(\(\) => \{ t\.settling = true; return asksSettled\(t\)\.then\(\(\) => \{ t\.over = true; \}\); \}\)/);
  assert.doesNotMatch(server, /\.finally\(\(\) => \{ t\.over = true; \}\)/);
});

// D. The Open in chat window showed the wrapper's own bar for ~5 s: hidden from the first paint when framed.
test("LB3 a framed page view hides its bar before the body is drawn; its own tab keeps it", () => {
  const html = P.pageWrapperHtml();
  const head = html.slice(0, html.indexOf("<body>"));
  assert.match(head, /<script src="\/page-frame\.js"><\/script>/);
  assert.match(head, /html\.pv-in \.pv-bar\{display:none!important\}/);
  const run = (framed) => {
    const doc = { documentElement: { className: "" } };
    const win = {}; win.self = win; win.top = framed ? {} : win;
    vm.runInNewContext(frameJs, { window: win, document: doc });
    return doc.documentElement.className;
  };
  assert.match(run(true), /\bpv-in\b/);
  assert.equal(run(false), "");
});

// E. Big mode's backdrop sat under the Pages view (z-index 60), so only the sidebar dimmed.
test("LB4 the page window's backdrop is over the main area, and the window over it", () => {
  const z = (sel) => Number((new RegExp(sel + "[^{]*\\{[^}]*z-index: (\\d+)").exec(css) || [])[1]);
  const back = z("\\.cd-pwin-host \\.cd-pwin-back"), win = z("\\.cd-pwin-host \\.cd-pwin "), pages = z("#gfApp \\.cd-page,");
  assert.ok(back > pages, "backdrop " + back + " over the Pages view " + pages);
  assert.ok(win > back);
});

// F. Pause all: each card says "Replies paused" too.
test("LB5 with Pause all on, every page card says Replies paused", () => {
  assert.match(page, /\(p\.repliesPaused \|\| pausedAll \? ' · Replies paused' : ''\)/);
});

// G. The count counted every task while a filter or search listed fewer.
test("LB6 the schedule count says how many are shown when a filter hides some", () => {
  assert.match(page, /\(list\.length !== tasks\.length \? list\.length \+ ' shown · ' : ''\) \+ tasks\.length \+ ' of ' \+ max \+ ' tasks<\/p>'/);
});

// H. A GitHub-event task with no repository of its own: Runs with names the event's repository.
// (2026-12-04, Coder is local only: the page lists old cloud tasks only to read and delete; Runs with names a repository
// only when the task has one, never "No repository".)
test("LB7 an old cloud task's Runs with names its repository only when it has one", () => {
  assert.match(page, /\(x\.repo \? ri\(ICON\.gh, x\.repo\) : ''\)/);
  // (Its own section only: the Memory page says "No repository" of chats started from scratch, 2026-12-25.)
  const runs = page.split("\n").filter((l) => l.includes(">Runs with</h4>"));
  assert.ok(runs.length >= 1);
  for (const l of runs) assert.equal(l.includes("No repository"), false, l.slice(0, 200));
});

// I. No empty "Running" header when nothing runs.
// (Since 2026-12-15 the Background window has no Running or Finished headings at all: "Show: Running" picks. bgwin-1215.)
test("LB8 the background panel shows Running only when something runs", () => {
  assert.equal(page.includes("bgSecHTML("), false, "no section headings");
  assert.match(page, /show === 'running' \? runH : show === 'finished' \? finH : runH \+ finH/);
});
