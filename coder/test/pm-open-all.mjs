// FOR THE TESTS THAT LOOK AT THE PERMISSIONS PAGE'S ROWS (2026-12-17; cards with a Show all since 2026-12-26): a long group starts with its first rows, and the groups a person
// opened are remembered on the computer (localStorage gf_pm_open_manual / gf_pm_open_auto). A test that reads or picks rows
// starts with every group already open, the way a person who opened them all would see the page:
//   await context.addInitScript(pmOpenAll, pmOpenKeys(["k1"]));   (the connectors' ids, when the test has any)
import { TOOL_CHOICE_GROUPS } from "../container/coder-toolchoices.mjs";

/** Every group's key on the page; `conns`: the ids of the connectors the test shows. */
export const pmOpenKeys = (conns = []) => TOOL_CHOICE_GROUPS.map((g) => "g:" + g)
  .concat(["bash:everyday", "bash:risky", "ps:everyday", "ps:risky", "folders", "sbx", "special"], conns.map((c) => "conn:" + c));

/** Run in the page before its own code (addInitScript): both lists remember every group as open. */
export function pmOpenAll(keys) {
  try { for (const l of ["manual", "auto"]) localStorage.setItem("gf_pm_open_" + l, JSON.stringify(keys)); } catch (e) { /* the page starts folded */ }
}

/** Open the Permissions page from the sidebar's More menu, then open every group on it. */
export async function openPermsPage(page) {
  await page.click("#cdSideMore");
  await page.click('.gf-moremenu [data-side-more="permissions"]');
  await page.waitForSelector(".cd-pm .cd-pm-sec", { timeout: 15000 });
  await openAllFolds(page);
}
/** Every group on the open Permissions page opened (after the connectors are read, so theirs too). */
export async function openAllFolds(page) {
  await page.waitForFunction(() => !/Reading your connectors/.test((document.querySelector("#cdPm-conn") || {}).textContent || ""), null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.querySelectorAll(".cd-pm-fold:not(.is-open) > .gfp-more").forEach((h) => h.click()));
}
/** Choose `v` ("allow", "ask" or "deny") on a row's switch, as a person does: its card is opened first when the row waits behind Show all. */
export async function pmPick(page, row, v) {
  await page.evaluate((r) => { const e = document.querySelector(r), c = e && e.closest(".gfp-card"), b = c && c.querySelector(".gfp-more"); if (b && e.closest(".is-more") && !c.classList.contains("is-open")) b.click(); }, row);
  await page.click(row + ' .gfp-sw label:has(input[value="' + v + '"])');
}
/** Every card of Mates' page opened too (its rows are the same). */
export const openAllCards = (page) => page.evaluate(() => document.querySelectorAll('.gfp-more[aria-expanded="false"]').forEach((b) => b.click()));
