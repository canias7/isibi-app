// SCREENSHOTS AND AN IN-BROWSER CHECK of a scheduled task's "When it needs my OK" (2026-12-19), the desktop bridge stubbed
// (sched-1215-page.mjs's, with a task set to Skip whose last run skipped two steps). At deviceScaleFactor 1.
// `node test/sched-skip-1219-page.mjs <out-dir>` writes the screenshots; sched-skip-1219.test.mjs SK5 runs its check.
import * as UI from "./fixtures/sched-ui.mjs";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { site15, openSchedule } from "./sched-1215-page.mjs";

const FOLDER = "/Users/ana/projects/shop";
const MORE = `(() => {
  const D = window.gofartherDesktop, now = Date.now(), H = 3600000;
  window.__skipMade = [];
  const list0 = D.scheduled.list;
  const mine = { name: 'nightly-deps', description: 'Update the dependencies', prompt: 'Update the dependency pins, run the tests, publish and push if they pass.', folder: '${FOLDER}', schedule: { kind: 'daily', time: '02:00' }, cron: '0 2 * * *', mode: 'default', model: '', effort: '', enabled: true, createdAt: now - 5 * 24 * H, nextRunAt: now + 14 * H, running: false, file: '/Users/ana/.coder/scheduled-tasks/nightly-deps/SKILL.md', ended: '', onAsk: 'skip',
    history: [
      { at: now - 10 * H, status: 'started', scheduledFor: now - 10 * H, via: 'schedule', chat: 'local-r7', skippedAsks: ['running npm publish', 'running git push origin main'] },
      { at: now - 34 * H, status: 'started', scheduledFor: now - 34 * H, via: 'schedule', chat: 'local-r6' },
    ], worktree: false, git: true, allowed: ['Bash(npm test)'], completed: false };
  D.scheduled.list = async () => [JSON.parse(JSON.stringify(mine)), ...(await list0())];
  D.scheduled.create = async (o) => { window.__skipMade.push(JSON.parse(JSON.stringify(o))); return { ok: true, task: { ...mine, ...o, history: [] } }; };
})();`;

/** The page with a Skip task, at deviceScaleFactor 1. */
export async function siteSkip(browser, opts = {}) {
  const realNew = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const ctx = await realNew({ ...o, deviceScaleFactor: 1 }); const add = ctx.addInitScript.bind(ctx); ctx.addInitScript = async (s) => { await add(s); if (/window\.__s15 = \[\]/.test(String(s))) await add(MORE); }; return ctx; };
  try { return await site15(browser, opts); } finally { browser.newContext = realNew; }
}
export { openSchedule };

if (import.meta.url === "file://" + process.argv[1]) {
  const out = process.argv[2];
  mkdirSync(out, { recursive: true });
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  try {
    const { p, errors } = await siteSkip(browser);
    await p.emulateMedia({ colorScheme: "light" });
    await openSchedule(p);
    await UI.openTask(p, "nightly-deps"); await p.waitForSelector(".cds-asks"); await p.screenshot({ path: path.join(out, "2-history-skipped-steps.png") });
    await UI.editTask(p, "nightly-deps"); await p.locator("#cdsOk").scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(out, "1-form-when-it-needs-my-ok.png") });
    console.log(JSON.stringify({ errors }, null, 1));
  } finally { await browser.close(); }
}
