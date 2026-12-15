// SCREENSHOTS AND AN IN-BROWSER CHECK of the Schedule page's new task options (2026-12-15), the desktop bridge stubbed
// (local-safe-1202-page.mjs's, with the tasks, isGit, allow, revoke and Keep computer awake added). `node
// test/sched-1215-page.mjs <out-dir>` writes the screenshots; sched-1215.test.mjs SC8 runs its check.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { site } from "./local-safe-1202-page.mjs";

const FOLDER = "/Users/ana/projects/shop";
const MORE = `(() => {
  const D = window.gofartherDesktop, now = Date.now(), H = 3600000;
  window.__s15 = []; window.__awake = { on: false };
  const T = [
    { name: 'daily-code-review', description: 'Review yesterday’s commits', prompt: 'Review the commits since yesterday and list anything risky.', folder: '${FOLDER}', schedule: { kind: 'weekdays', time: '09:00' }, cron: '0 9 * * 1-5', mode: 'default', model: '', effort: '', enabled: true, createdAt: now - 9 * 24 * H, nextRunAt: now + 20 * H, running: false, file: '/Users/ana/.coder/scheduled-tasks/daily-code-review/SKILL.md', ended: '', history: [], worktree: true, git: true, allowed: ['Bash(npm test)', 'Bash(git log:*)', 'Edit'], completed: false },
    { name: 'check-deploy', description: 'Check the deploy went out', prompt: 'Check that yesterday’s deploy is live.', folder: '${FOLDER}', schedule: { kind: 'once', at: now - 5 * H }, cron: '', mode: 'default', model: '', effort: '', enabled: false, createdAt: now - 30 * H, nextRunAt: null, running: false, file: '', ended: 'ran once', history: [{ at: now - 5 * H, status: 'started', scheduledFor: now - 5 * H, via: 'schedule', chat: 'local-r9' }], worktree: false, git: true, allowed: [], completed: true, byChat: true },
  ];
  const find = (n) => T.find((t) => t.name === n);
  D.scheduled.list = async () => JSON.parse(JSON.stringify(T));
  D.scheduled.isGit = async (f) => { window.__s15.push(['isGit', f]); return f === '${FOLDER}'; };
  D.scheduled.allow = async (o) => { window.__s15.push(['allow', o]); return { ok: true }; };
  D.scheduled.revoke = async (o) => { window.__s15.push(['revoke', o]); const t = find(o.name); t.allowed = t.allowed.filter((r) => r !== o.rule); return { ok: true, task: JSON.parse(JSON.stringify(t)) }; };
  D.scheduled.edit = async (o) => { window.__s15.push(['edit', o]); const t = find(o.name || o.old); if (t && typeof (o.task || o).worktree === 'boolean') t.worktree = (o.task || o).worktree; return { ok: true, task: JSON.parse(JSON.stringify(t || T[0])) }; };
  D.scheduled.onChanged = (fn) => { window.__s15changed = fn; return () => {}; };
  D.awake = { get: async () => ({ on: window.__awake.on, holding: window.__awake.on }), set: async (v) => { window.__s15.push(['awake', v]); window.__awake.on = v === true; return { on: window.__awake.on, holding: window.__awake.on }; } };
})();`;

/** The page with the 2026-12-15 tasks. */
export async function site15(browser, opts = {}) {
  const realNew = browser.newContext.bind(browser);
  // (local-safe-1202-page's site() makes its own context: this adds the extra bridge to it, after its own.)
  browser.newContext = async (o) => { const ctx = await realNew(o); const add = ctx.addInitScript.bind(ctx); ctx.addInitScript = async (s) => { await add(s); await add(MORE); }; return ctx; };
  try { return await site(browser, opts); } finally { browser.newContext = realNew; }
}
export async function openSchedule(p) {
  await p.click("#cdSideSchedule");
  await p.waitForSelector("[data-lsc-pick]");
}

if (import.meta.url === "file://" + process.argv[1]) {
  const out = process.argv[2];
  mkdirSync(out, { recursive: true });
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site15(browser);
    await p.emulateMedia({ colorScheme: "light" });
    await openSchedule(p);
    await p.click('[data-lsc-pick="daily-code-review"]');
    await p.waitForSelector("#cdLscAllow");
    await p.screenshot({ path: path.join(out, "s15-1-always-allowed.png") });
    await p.click("[data-lsc-edit]"); await p.waitForSelector("#cdLscWt");
    await p.locator(".cd-lsc-wt").scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(out, "s15-2-worktree-switch.png") });
    await p.click("[data-lsc-fx]").catch(() => {});
    await openSchedule(p);
    await p.click("[data-lsc-sort]"); await p.waitForSelector("#cdLscDone");
    await p.screenshot({ path: path.join(out, "s15-3-include-completed-menu.png") });
    await p.click("#cdLscDone");
    await p.waitForSelector('[data-lsc-pick="check-deploy"]');
    await p.screenshot({ path: path.join(out, "s15-4-include-completed-on.png") });
    await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSetAwake", { timeout: 15000 });
    await p.locator("#cdSetAwake").scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(out, "s15-5-keep-awake.png") });
    console.log(JSON.stringify({ errors }, null, 1));
  } finally { await browser.close(); }
}
