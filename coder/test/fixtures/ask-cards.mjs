// EVERY KIND OF THING THAT ASKS (2026-12-30), as its event comes from the agent: for the tests and screenshots of the ask card (public/ask-card.js).
export const T = Date.now() - 60e3;
const PAGE = "Your Permissions page says to ask first.", words = JSON.stringify({ title: "Miami packing list", content: "Hat, towel, sunscreen, charger" }, null, 2);
const long = Array.from({ length: 30 }, (_, k) => "echo step " + (k + 1)).join("\n");
/** Coder's asks: [name, what it says first, the event]. */
export const CODER = [
  ["command", "I need to install Stripe first.", { tool: "bash", desc: "Install the Stripe package", lines: ["npm install stripe"], why: "Your Permissions page says to ask before Coder uses Bash." }],
  ["long-command", "I’ll set up the shop’s data.", { tool: "bash", desc: "Fill the test shop", lines: long.split("\n"), hosts: ["api.example.com"] }],
  ["edit", "I found it. The discount is taken off twice.", { tool: "edit", path: "/work/my-shop/cart.js", why: "Do you want to make this edit to cart.js?", change: { kind: "update", add: 1, del: 1, lines: ["-total = sum - off - off", "+total = sum - off"] } }],
  ["create", "I’ll keep the prices in one file.", { tool: "write", path: "/work/my-shop/src/prices.js", why: "Do you want to create prices.js?", change: { kind: "create", add: 3, del: 0, lines: ["+export const prices = {", "+  mug: 12,", "+};"] } }],
  ["outside-file", "The list is on your desktop.", { tool: "write", path: "/Users/ana/Desktop/list.txt", out: true, lands: "/Users/ana/Desktop/list.txt", why: "Do you want to create list.txt?", change: { kind: "create", add: 1, del: 0, lines: ["+Mugs: 12"] } }],
  ["read-outside", "I’ll look at your notes.", { tool: "read", path: "/Users/ana/Documents/notes.txt", why: "This file is outside this chat’s folder." }],
  ["web-page", "I’ll read how Stripe does it.", { tool: "web_fetch", url: "https://docs.stripe.com/payments/checkout?lang=node", why: "Coder wants to fetch content from docs.stripe.com", forChat: true }],
  ["web-search", "I’ll look that up.", { tool: "web_search", what: "Coder wants to search the web for: stripe checkout with express" }],
  ["browser", "I’ll open the shop to look.", { tool: "browser_site", site: "shop.example.com", url: "https://shop.example.com/cart?item=mug", why: "Coder's browser would open shop.example.com for the first time in this chat.", forChat: true }],
  ["browser-step", "The form is ready.", { tool: "browser_risk", hookTool: "file_upload", risk: "upload", site: "shop.example.com", files: ["mug.png (240 KB)"], what: "Upload mug.png (240 KB) to shop.example.com", why: "Coder wants to put a file from this chat on the page." }],
  ["connector", "It’s ready. I’ll add it to your issues.", { tool: "connector", hookTool: "mcp__linear__create_issue", what: "Use Linear: create_issue", logo: "linear.svg", displayName: "Create issue", input: JSON.stringify({ title: "The discount is taken off twice", description: "Seen in cart.js, in the total.", priority: 2 }, null, 2), why: "Your Connectors page says to ask before Coder uses Linear." }],
  ["connector-file", "I’ll put the picture on the issue.", { tool: "connector_file", app: "Linear", logo: "linear.svg", what: "Send `report.pdf` to Linear?", files: ["report.pdf"], why: "The first file from your computer to Linear." }],
  ["push", "The fix is ready.", { tool: "bash", kind: "push", hookTool: "mcp__github__push_branch", what: "git push origin fix-discount", lines: ["git push origin fix-discount"], desc: "Send the branch" }],
  ["pull-request", "I’ll open it for you.", { tool: "pull_request", what: "Open a pull request: Take the discount off once", post: [{ at: "Title", text: "Take the discount off once" }, { at: "Description", text: "The total took it off twice.\n\nFixed in cart.js." }] }],
  ["page", "Your page is ready.", { tool: "artifact", what: "Publish the page “Mug prices”: anyone with its link can open it", caps: [{ name: "downloads", meaning: "It can save a file on your computer." }] }],
  ["schedule", "I’ll check the shop every weekday.", { tool: "create_scheduled_task", what: "Create the scheduled task “Check the shop”, on 0 10 * * 1-5: Open the shop and say whether it works. · mode: Auto", schedMode: "auto" }],
  ["wake-up", "I’ll look again in a while.", { tool: "schedule_wakeup", what: "Wake up the loop later: see whether the build finished" }],
  ["memory", "I’ll remember that.", { tool: "memory", what: "Keep in memory: Prices are in euros", why: PAGE }],
  ["helper", "Its helper needs this.", { tool: "bash", agent: "Count words", desc: "Count the words", lines: ["wc -w notes.md"] }],
  ["outside-sandbox", "It needs the whole computer.", { tool: "bash", outside: "retry", desc: "Start the database", lines: ["docker compose up -d"] }],
  ["sandbox-site", "It needs a package.", { tool: "sandbox_host", host: "registry.example.com", what: "npm install mugs", why: "registry.example.com is not on your allowed sites." }],
].map(([name, says, e]) => [name, says, { type: "permission", pid: "p-" + name, at: T + 3000, ...e }]);
/** A Mate's, in the cloud. */
export const MATE = [
  ["connector", "It’s ready. I’ll add it to your trips.", { kind: "connector", site: "Notion", step: "Use Notion: Create page", logo: "notion.svg", request: true, why: PAGE, detail: words }],
  ["edit", "I’ll add it to the list.", { kind: "tool", step: "Change a file: Miami packing list.md", why: PAGE, card: { kind: "edit", title: "Edit this file?", at: "Miami packing list.md", lines: ["Adds “Sunscreen”."], yes: "Allow", no: "Don’t edit it", own: "Travel", change: { kind: "update", add: 1, del: 0, lines: ["-Towel", "+Towel", "+Sunscreen"] } } }],
  ["create", "I’ll write it in a file.", { kind: "tool", step: "Write a new file: Miami budget.md", why: PAGE, card: { kind: "write", title: "Write this file?", at: "Miami budget.md", lines: ["A new file in Travel’s folder."], yes: "Allow", no: "Don’t write it", fresh: true, own: "Travel", change: { kind: "create", add: 3, del: 0, lines: ["+Flight 210", "+Hotel 640", "+Food 300"] } } }],
  ["command", "I’ll make the pictures smaller.", { kind: "tool", step: "Run a command: mogrify -resize 1200 *.jpg", why: PAGE }],
  ["post", "Your review is ready.", { step: "Click “Post”", site: "google.com", card: { kind: "post", title: "Post this review?", at: "On google.com. Anyone can see it.", body: "★★★★★\nGreat pasta, and a quiet table by the window.", yes: "Allow", no: "Don’t post" } }],
  ["upload", "The form asks for a photo.", { step: "Upload a file", site: "airline.example.com", card: { kind: "upload", title: "Upload this file?", at: "To airline.example.com", lines: ["passport.jpg, 240 KB", "It has your name and ID number in it."], yes: "Allow", no: "Don’t send it" } }],
  ["cancel", "I found the booking.", { step: "Click “Cancel booking”", site: "hotel.example.com", card: { kind: "delete", title: "Cancel this booking?", at: "On hotel.example.com", lines: ["Booking 48213: Hotel Miramar.", "This can’t be undone."], yes: "Cancel booking", no: "Don’t cancel" } }],
  ["step", "I’m on the form.", { step: "Click “Send request”", site: "clinic.example.com", why: "It sends your name and phone number.", warn: "This sends something in your name.", bySite: "clinic.example.com", detail: "Name: Ana Silva\nPhone: 555 0100", form: true }],
  ["schedule", "I can do that each morning.", { kind: "schedule", step: "Run “Morning news” every day at 8:00 AM", why: "Each run is a message for Mate, so it uses Grok. First run: Thu 8:00 AM.", detail: "Tell me the news in three lines." }],
  ["page", "Your page is ready.", { kind: "tool", step: "Make the page “Miami trip” public", card: { kind: "page", title: "Make this page public?", at: "“Miami trip”", lines: ["Anyone with the link can open it."], yes: "Allow", no: "Keep it private" } }],
  ["delete", "The folder is not needed any more.", { kind: "tool", step: "Run a command: rm -r old", sure: { kind: "delete", title: "Delete the folder old forever?", lines: ["12 files. You can’t get them back."], yes: "Delete", no: "Keep it" }, detail: "rm -r old" }],
].map(([name, says, e]) => [name, says, { type: "approval", id: "a-" + name, at: T + 3000, url: "", ...e }]);
/** A Mate's on this computer. */
export const HERE = [
  ["command", { tool: "bash", lines: ["ls -la"], why: PAGE, perm: "t_bash" }],
  ["folder", { tool: "read", path: "/Users/ana/Downloads/ticket.pdf", allowFolder: "/Users/ana/Downloads", why: "This file is outside its folder." }],
  ["tool", { tool: "gloopy", kind: "step", cat: "tool", what: "Create a picture: a beach at night", why: PAGE, perm: "t_image" }],
  ["connector", { tool: "connector", hookTool: "mcp__notion__create_page", what: "Use Notion: Create page", logo: "notion.svg", input: words, why: PAGE, perm: "plugin:notion:create_page" }],
].map(([name, e]) => [name, { type: "permission", pid: "h-" + name, at: T + 3000, ...e }]);
/** The chat such a card stands in, and what the server says of it. */
export function chatOf(who, says, e, asked = "Go on.") {
  const events = [{ type: "user", text: asked, at: T }, ...(who === "mate" ? [{ type: "done", text: says, at: T + 2000 }, e] : [{ type: "text", text: says, at: T + 2000 }, e])];
  return { events, o: who === "mate" ? { project: { pending: { id: e.id, kind: "approval", step: e.step }, waiting: "approval" } } : { running: true, project: { where: undefined, folder: "/work/my-shop" } } };
}
