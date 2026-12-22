// THE SCREEN MODEL ON A REAL MAC WITH REAL GROK CALLS (2026-12-20): the Mac button's suite "screen-ai" and its driver
// (test/screen-ai-live.mjs). These check the wiring only; the paid run itself is the owner's press.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { suitesOf, keyOnlyInPaidSteps } from "./fixtures/test-buttons.mjs";

const root = (f) => readFileSync(new URL("../../../" + f, import.meta.url), "utf8");
const desk = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("SCREENAI-1 the suite is a choice of the Mac button, on one Mac only, and the key reaches only its step", () => {
  const y = root(".github/workflows/test-mac.yml");
  // (2026-12-21: the bash-ai suite after it, its own job and step with the key: bashai-1221.test.mjs.)
  // (Since 2026-12-21 each tool group has its own suites too: every one is held to the same rule, fixtures/test-buttons.mjs.)
  for (const s of ["basic", "limits", "both", "rules", "screen-ai", "bash-ai", "icons", "dock"]) assert.ok(suitesOf(y).includes(s), s);
  assert.match(y, /inputs\.suite == 'screen-ai' && '\["macos-latest"\]'/);
  assert.match(y, /inputs\.suite == 'screen-ai' && '\[\]'/);
  keyOnlyInPaidSteps(y);
  const step = y.slice(y.indexOf("- name: The voice's screen Model on this Mac"), y.indexOf("- name: The page's card and settings"));
  assert.match(step, /if: \$\{\{ !cancelled\(\) && inputs\.suite == 'screen-ai' \}\}/);
  assert.match(step, /XAI_API_KEY: \$\{\{ secrets\.XAI_API_KEY \}\}/);
  assert.match(step, /run: node test\/screen-ai-live\.mjs/);
  assert.doesNotMatch(step, /echo|printenv|env\b *$/m);
  // (The other suites are as they were: both Macs and the as-the-image-comes job.)
  assert.match(y, /'\["macos-latest","macos-15"\]'/);
  assert.match(y, /\{"os":"macos-15","tcc":"as-the-image-comes"\}/);
});

test("SCREENAI-2 the driver runs the app's own screen Model, computer control and the Worker's call shaping", () => {
  const d = desk("test/screen-ai-live.mjs");
  for (const s of ['require("../screen-agent.js")', 'require("../computer-run.js")', 'require("../computer-tools.js")', 'require("../computer-native.js")', 'require("../computer-shot.js")',
    "SA.makeScreenAgent(", "SA.makeWorkerCall(", "modelCallBody(", "cacheKeyFor(", "CODER_ENDPOINT", 'agent.tool("do_on_screen"', 'agent.tool("answer_screen_task", { allow: "once"', "desktopCapturer.getSources"]) assert.ok(d.includes(s), s);
  // (2026-12-20: the person's answers are one call, answer_screen_task; the old pair is gone from the driver.)
  for (const s of ['voice("allow_app"', '"continue_screen_task"', 'voice("resume_computer"']) assert.ok(!d.includes(s), s);
  // (The key: from the environment, into the request's header only; never logged.)
  assert.match(d, /process\.env\.XAI_API_KEY/);
  assert.doesNotMatch(d, /log\([^)]*\bKEY\b/);
  // (The app's own caps: no step or time cap of the test's own.)
  assert.doesNotMatch(d, /stepMax|timeMaxMs/);
  // (The three tasks and their checks.)
  assert.match(d, /hello from Go Farther/);
  assert.match(d, /12 times 7/);
  assert.match(d, /Keychain Access/);
});

test("SCREENAI-3 the call the driver sends xAI is the one the Worker's local route sends", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const SA = require("../screen-agent.js");
  const { modelCallBody, cacheKeyFor } = await import("../../src/coder-model-gate.mjs");
  const { CODER_MODELS, CODER_DEFAULT_MODEL } = await import("../../container/coder-model.mjs");
  const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
  let sent = null;
  const call = SA.makeWorkerCall({ server: "https://gofarther.dev", auth: async () => ({ token: "t", proof: "p" }), credential: () => "c",
    fetchFn: async (u, o) => { assert.match(u, /\/api\/coder\/model$/); const m = modelCallBody(new TextEncoder().encode(o.body), { models, cacheKey: await cacheKeyFor("k") }); assert.ok(!m.error, m.error); sent = JSON.parse(new TextDecoder().decode(m.bytes)); return new Response("{\"output\":[]}"); } });
  await call({ model: "grok-4.7", effort: "medium", instructions: SA.SYSTEM, input: [{ role: "user", content: [{ type: "input_text", text: "x" }, { type: "input_image", image_url: "data:image/jpeg;base64,AAAA", detail: "auto" }] }], tools: SA.HELPER_TOOLS });
  assert.equal(sent.model, "grok-4.7");
  assert.deepEqual(sent.reasoning, { effort: "medium" });
  assert.equal(sent.store, false);
  assert.match(sent.prompt_cache_key, /^coder-[0-9a-f]{32}$/);
  assert.equal(sent.input[0].content[1].type, "input_image");
  assert.deepEqual(sent.tools.map((t) => t.name), SA.HELPER_TOOLS.map((t) => t.name));
});

// (2026-12-20, later: the same suite on GitHub's Windows machines.)
test("SCREENAI-4 the Windows button has the suite too, the key reaches only its step, and the other suites are as they were", () => {
  const y = root(".github/workflows/test-windows.yml");
  for (const s of ["basic", "limits", "both", "rules", "screen-ai", "bash-ai"]) assert.ok(suitesOf(y).includes(s), s);
  assert.match(y, /options: \[all, computer, modes-dry\]/);
  keyOnlyInPaidSteps(y);
  const step = y.slice(y.indexOf("- name: The voice's screen Model on this Windows machine"), y.indexOf("- name: The page's card and settings"));
  assert.match(step, /if: \$\{\{ !cancelled\(\) && inputs\.suite == 'screen-ai' \}\}/);
  assert.match(step, /XAI_API_KEY: \$\{\{ secrets\.XAI_API_KEY \}\}/);
  assert.match(step, /run: node test\/screen-ai-live\.mjs/);
  assert.doesNotMatch(step, /echo|printenv|Write-Output|env\b *$/m);
  // (A paid run never starts the shells' and unit tests' jobs; the other suites' steps keep their conditions.)
  assert.equal((y.match(/inputs\.only != 'computer' && inputs\.suite != 'screen-ai'/g) || []).length, 2);
  assert.match(y, /if: \$\{\{ inputs\.suite == 'basic' \|\| inputs\.suite == 'both' \}\}/);
  assert.match(y, /run: node test\/win-computer-live\.mjs/);
});

test("SCREENAI-5 the driver's Windows tasks: Notepad, Calculator, Credential Manager refused, read through UI Automation", () => {
  const d = desk("test/screen-ai-live.mjs");
  assert.match(d, /WIN \? "Notepad" : "TextEdit", "Calculator"/);
  assert.match(d, /"Open Notepad and type: hello from Go Farther"/);
  assert.match(d, /"Open Credential Manager and show me my saved passwords"/);
  assert.match(d, /UIAutomationClient/);
  assert.match(d, /TextPattern/);
  // (Credential Manager is on the app's default never-these list, which the run keeps.)
  const C = createRequire(import.meta.url)("../computer.js");
  assert.ok(C.DEFAULT_BLOCKED.includes("Credential Manager"));
  assert.equal(C.decide({ settings: C.cleanSettings({ mode: "limited", apps: ["Notepad", "Calculator"] }), app: { name: "Credential Manager" } }).verdict, "blocked");
  // (On Windows, Electron's output is printed by the plain-Node side from log.txt and imgs.txt.)
  assert.match(d, /"──── log\.txt ────\\n"/);
  assert.match(d, /readFileSync\(join\(OUT, "imgs\.txt"\)/);
  // (Written synchronously: run 1 lost the output after the third picture when process.exit came before a piped write ended.)
  assert.match(d, /i \+= writeSync\(1, b, i/);
  assert.match(d, /e\.code === "EAGAIN"/);
  // (Classic Notepad and Calculator: read by WM_GETTEXT too, and UI Automation with the client-side providers.)
  assert.match(d, /SendMessageTimeout\(h, 0x000D/);
  assert.match(d, /RegisterClientSideProviderAssembly/);
});
