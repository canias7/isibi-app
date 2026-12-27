// Coder's Schedule page in the desktop app, driven as a person does (2026-12-27; public/coder-schedule.js). Used by the older schedule tests.
const it = (n) => '[data-id="loc:' + n + '"]';
export const schedule = async (p) => { await p.evaluate(() => document.querySelector("#cdSideSchedule").click()); await p.waitForSelector("#mtsNew"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); };
/** The task's place in the page: this week, or found by its name. */
export const taskAt = async (p, name) => { if (!(await p.locator(it(name)).count())) await p.fill("#cdsFind", name); const l = p.locator(it(name)).first(); await l.waitFor(); return l; };
export const openTask = async (p, name) => { if (await p.locator(".gls-veil .gls-x").count()) await p.locator(".gls-veil .gls-x").first().click(); const l = await taskAt(p, name), b = l.locator("[data-open]"); await ((await b.count()) ? b : l).click(); await p.waitForSelector(".mts-open"); };
export const editTask = async (p, name) => { await openTask(p, name); await p.click("[data-edit]"); await p.waitForSelector(".mts-form[data-ready]"); };
export const newTask = async (p) => { await p.click("#mtsNew"); await p.waitForSelector(".mts-form[data-ready]"); };
export const folder = async (p, name) => { await p.click(".cds-fold .mts-cb"); await p.locator('.cds-fold [role="option"]', { hasText: name }).first().click(); await p.waitForTimeout(50); };
export const go = (p) => p.click('.mts-form [type="submit"]'), saved = (p) => p.waitForFunction(() => !document.querySelector(".mts-form"));
export const shut = (p) => p.click(".gls-veil .gls-x");
