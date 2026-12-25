// A MADE-UP CHAT'S RUNNER for the question before quitting (desk-app-cases.js): it does what `state.json` in its folder says:
// { working, running (waiting for an answer), hang }. No agent, no model.
"use strict";
const fs = require("fs");
process.on("message", (m) => {
  if (m.type === "init") process.send({ type: "ready", folder: m.folder });
  if (m.type !== "call") return;
  let s = {}; try { s = JSON.parse(fs.readFileSync("state.json", "utf8")); } catch { /* idle */ }
  if (!s.hang) process.send({ type: "reply", id: m.id, status: 200, body: { ok: true, running: !!(s.working || s.running), working: !!s.working, background: [] } });
});
process.on("disconnect", () => process.exit(0));
setInterval(() => {}, 1000);
