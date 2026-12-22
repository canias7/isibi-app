// THE HOME FOLDER CAN'T BE TRUSTED, WHATEVER WAY IT IS REACHED (2026-12-22, docs/features/permissions.md). It was compared by the
// letters of its path: in other letters (Mac, Windows), and every folder above it (the disk itself, /Users, C:\Users), it could
// be trusted. TH1 above it; TH2 other letters; TH3 links; TH4 what stays allowed; TH5 one trusted before is not trusted now.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { makeFolders, holdsHome } = require("../folders.js");

const ABOVE = "This folder has your whole home folder in it, so it can't be trusted. Choose a folder inside your home folder.";
const HOME = "Your home folder can't be trusted. Choose a folder inside it.";
const setup = () => {
  const top = realpathSync.native(mkdtempSync(path.join(tmpdir(), "coder-home-")));
  const home = path.join(top, "Users", "ana"), app = path.join(home, "app"), other = path.join(top, "work");
  mkdirSync(app, { recursive: true }); mkdirSync(other);
  const file = path.join(top, "f.json");
  return { top, home, app, other, file, f: makeFolders({ file, home }), done: () => rmSync(top, { recursive: true, force: true }) };
};
const refused = (f, p, why) => { f.add(p); assert.equal(f.problem(p), why, p); assert.equal(f.trust(p), false, p); assert.equal(f.readOnly(p), false, p); assert.equal(f.isTrusted(p), false, p); assert.equal(f.isReadOnly(p), false, p); };

test("TH1 the home folder, and every folder with it inside up to the disk itself: not trusted, not even read only, and why", () => {
  const { top, home, f, done } = setup();
  try {
    refused(f, home, HOME);
    for (const p of [path.dirname(home), top, path.parse(top).root]) refused(f, p, ABOVE);
  } finally { done(); }
});

test("TH2 in other letters, where the disk takes them for the same folder", () => {
  assert.equal(holdsHome("c:\\users\\ANA", "C:\\Users\\ana", path.win32), "home");
  assert.equal(holdsHome("C:\\USERS", "C:\\Users\\ana", path.win32), "above");
  assert.equal(holdsHome("c:\\", "C:\\Users\\ana", path.win32), "above");
  for (const p of ["D:\\", "D:\\work", "C:\\Users\\ana\\app", "C:\\Users\\anabel", "C:\\work"]) assert.equal(holdsHome(p, "C:\\Users\\ana", path.win32), "", p);
});

test("TH3 through links: a link to it, a home folder that is itself a link, and a link to a folder above", { skip: process.platform === "win32" && "links need rights on Windows" }, () => {
  const { top, home, app, f, done } = setup();
  try {
    symlinkSync(home, path.join(top, "me")); symlinkSync(path.dirname(home), path.join(top, "all"));
    for (const p of [path.join(top, "me"), path.join(top, "all")]) { f.add(p); assert.ok(f.problem(p), p); assert.equal(f.trust(p), false); assert.equal(f.readOnly(p), false); }
    // (The home folder's own setting is a link: the real one is still home.)
    const g = makeFolders({ file: path.join(top, "g.json"), home: path.join(top, "me") });
    refused(g, home, HOME); refused(g, top, ABOVE);
    g.add(app); assert.equal(g.trust(app), true);
  } finally { done(); }
});

test("TH4 a folder in the home folder, one beside it, and another disk's own top are trusted as before", () => {
  const { app, other, f, done } = setup();
  try {
    for (const p of [app, other]) { f.add(p); assert.equal(f.problem(p), ""); assert.equal(f.trust(p), true); assert.equal(f.isTrusted(p), true); }
  } finally { done(); }
});

test("TH5 one trusted before this rule is asked about no more; a trusted folder that was moved is not trusted at its new place", () => {
  const { top, home, app, file, done } = setup();
  try {
    writeFileSync(file, JSON.stringify([{ path: path.dirname(home), trusted: true }, { path: app, trusted: true }]));
    const f = makeFolders({ file, home });
    assert.equal(f.isTrusted(path.dirname(home)), false);
    assert.equal(f.isTrusted(app), true);
    const moved = path.join(top, "work", "app"); renameSync(app, moved);
    assert.equal(f.isTrusted(app), false); assert.equal(f.isTrusted(moved), false);
    f.add(moved); assert.equal(f.isTrusted(moved), false); assert.equal(f.trust(moved), true);
  } finally { done(); }
});
