// THE APP STARTED WHILE IT IS ALREADY OPEN (hunt-19-second-start.test.mjs): this holds the app's place, as the open app does, starts
// the app's own main.js a second time with the same data folder, and prints how that second one ended.
"use strict";
const { app } = require("electron"), { spawn } = require("child_process"), path = require("path");
const got = app.requestSingleInstanceLock(), links = [];
app.on("second-instance", (_e, argv) => links.push((argv || []).find((a) => a.startsWith("gofarther://")) || ""));
app.whenReady().then(() => {
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/_proxy$/i.test(k)) delete env[k];
  const p = spawn(process.execPath, ["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND", "--user-data-dir=" + app.getPath("userData"), path.join(__dirname, "..", ".."), "gofarther://signin?x=1"], { env, stdio: "ignore" });
  const t = setTimeout(() => p.kill("SIGKILL"), 20000);
  p.on("exit", (code) => { clearTimeout(t); setTimeout(() => { process.stdout.write("TWICE " + JSON.stringify({ got, code, links }) + "\n"); app.exit(0); }, 500); });
});
