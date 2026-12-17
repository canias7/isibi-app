// FOR THE TESTS THAT LOOK AT THE PERMISSIONS PAGE'S ROWS (2026-12-17): the page's groups start folded, and the groups a person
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
  await page.evaluate(() => document.querySelectorAll(".cd-pm-fold:not(.is-open) > .cd-pm-fh").forEach((h) => h.click()));
}
