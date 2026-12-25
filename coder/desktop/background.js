// GOING ON WITH THE WINDOW CLOSED (2026-12-25): a Mate on this computer does its jobs and its schedules while the app runs, as an
// assistant that lives on a computer should. On Windows (and Linux) closing the window used to quit the app, and with it every job; on
// a Mac the app always stayed. So: closing the window keeps the app by its icon (the tray), when there is something to stay for: a
// Mate made here, or a scheduled task that is on. Quit, on that icon and in the menu, still quits.
//
// Two choices in Mate's settings, "This computer", kept in background.json in the app's data folder:
//   - keep:  "Keep running when I close the window", on to begin with. Not on a Mac, which stays by itself.
//   - login: "Start when I log in", off to begin with. Started so, it opens no window.
// No Electron in this file, so the tests run it.
"use strict";
const { writeWhole, readKept } = require("./keep-file.js");

function makeBackground({ file, platform = process.platform }) {
  let v = null;
  const read = () => v || (v = (() => { const x = readKept(file, (y) => y && typeof y === "object" && !Array.isArray(y)) || {}; return { keep: x.keep !== false, login: x.login === true, told: x.told === true }; })());
  const save = (o) => { v = { ...read(), ...o }; try { writeWhole(file, JSON.stringify(v)); } catch { /* this run only */ } return v; };
  return {
    settings: () => ({ keep: read().keep, login: read().login, canKeep: platform !== "darwin" }),
    set(o) { const x = {}; for (const k of ["keep", "login"]) if (o && typeof o[k] === "boolean") x[k] = o[k]; if (Object.keys(x).length) save(x); return this.settings(); },
    /** Whether closing the window leaves the app running. `mates`: Mates made on this computer; `tasks`: scheduled tasks that are on. */
    stays: ({ mates = 0, tasks = 0, quitting = false } = {}) => !quitting && platform !== "darwin" && read().keep && (Number(mates) > 0 || Number(tasks) > 0),
    /** The first time it stays: said once, so nobody wonders where the app went or how to quit it. */
    firstTime() { if (read().told) return false; save({ told: true }); return true; },
  };
}
/** What is said that one time. */
const STILL_ON = Object.freeze({ title: "Go Farther is still running", body: "Mate can finish its jobs and run its schedules with the window closed. To quit, use the Go Farther icon by the clock." });

module.exports = { makeBackground, STILL_ON };
