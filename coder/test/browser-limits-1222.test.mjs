// THE BUILT-IN BROWSER'S TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (tool group 13 of the test program): half 1 of 2 of the
// scenarios, the other in browser-limits-b-1222.test.mjs. What runs, and why in two: fixtures/browser-limits.mjs.
import { test } from "node:test";
import { browserLimits, skip } from "./fixtures/browser-limits.mjs";

test("BR1222: the built-in browser's tools at every parameter and limit, through the real runner and the real Browser pane (scripted model), half 1 of 2", { timeout: 900_000, skip }, () => browserLimits(1, 460));
