/**
 * The names of Claude in Chrome's browser tools in Coder (the
 * coder-chrome.mjs has the tools). No Node module here: coder-toolsearch.mjs, which Coder's Worker loads too, takes the
 * held-back ones and their hints from this file.
 */
/** Claude in Chrome's tools as Coder offers them (Claude Code's names, as its /mcp "View tools" lists them). */
export const CHROME_TOOL_NAMES = Object.freeze(["tabs_context_mcp", "tabs_create_mcp", "tabs_close_mcp", "navigate", "read_page", "find", "get_page_text", "computer", "form_input", "javascript_tool", "read_console_messages", "read_network_requests", "resize_window", "file_upload", "upload_image", "update_plan", "browser_batch", "gif_creator", "preview_start", "preview_stop", "preview_list", "preview_logs", "request_access", "browser_handoff"]);
/** All held back until tool_search loads them (coder-toolsearch.mjs DEFERRED_TOOLS takes these). */
export const EXTRA_DEFERRED = Object.freeze([...CHROME_TOOL_NAMES]);
/** Claude Code's names, for rules and hooks (Projects; Claude in Chrome's are its MCP server's tools). */
export const EXTRA_CC_NAMES = Object.freeze({ ...Object.fromEntries(CHROME_TOOL_NAMES.map((n) => [n, (/^preview_/.test(n) || n === "request_access" || n === "browser_handoff" ? "mcp__Claude_Browser__" : "mcp__claude-in-chrome__") + n])) });
/** Their search hints (tool_search), Coder's words. */
export const EXTRA_HINTS = Object.freeze({
  tabs_context_mcp: "browser: list the tabs of Coder's own browser (Chrome)",
  tabs_create_mcp: "browser: open a new tab in Coder's own browser",
  tabs_close_mcp: "browser: close a tab Coder opened",
  navigate: "browser: go to a web address, or back or forward, in a tab",
  read_page: "browser: read a page as an outline of numbered elements",
  find: "browser: find elements on a page by words",
  get_page_text: "browser: get a page's main text",
  computer: "browser: click, right-click, double-click, drag, type, press keys, scroll, hover, wait, zoom or take a screenshot in a tab",
  read_console_messages: "browser: read a tab's console messages and errors",
  read_network_requests: "browser: read a tab's network requests",
  resize_window: "browser: resize the browser window",
  upload_image: "browser: upload a screenshot into a page",
  update_plan: "browser: tell the owner the sites and steps of a browser task, approved with one card",
  form_input: "browser: set a form field's value by its ref",
  javascript_tool: "browser: run JavaScript in the page and get its result",
  file_upload: "browser: upload files from the working directory to a page's file field",
  browser_batch: "browser: run several browser steps in one call",
  preview_start: "browser: start the project's dev server (.coder/launch.json) and open it in the browser, or open an address in it",
  preview_stop: "browser: stop a dev server started with preview_start",
  preview_list: "browser: list the dev servers running for this project",
  preview_logs: "browser: read what a dev server printed, its errors too",
  request_access: "browser: ask the owner to allow the browser to use a site, when a browser tool says it is not allowed yet",
  browser_handoff: "browser: ask the owner to do a step themselves in Coder's browser (a sign-in, a CAPTCHA), then go on",
  gif_creator: "browser: record the browser as an animated GIF (start, stop, export, clear) for a demo",
});
