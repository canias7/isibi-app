// FILES CODER SENT YOU IN A LOCAL CHAT (2026-12-17; sent-files.js): the page may read, open, show and check only the paths that
// chat's send_user_file sent (the runner's word, local.js), a picture read at most 20 MB, and never through a link put there since.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, realpathSync, symlinkSync, unlinkSync, rmSync, openSync, ftruncateSync, closeSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeSentFiles, READ_MAX, pictureType } = require("../sent-files.js");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const store = (d, o = {}) => { const did = []; return { did, s: makeSentFiles({ file: join(d, "state", "sent-files.json"), openPath: async (f) => { did.push("open:" + f); return ""; }, showItem: (f) => did.push("show:" + f), ...o }) }; };

test("SN1 the allow-list: only a path this chat's runner sent; another path, another chat's, a relative or empty path are refused, and nothing is opened", async () => {
  const d = tmp("sn1");
  const a = join(d, "a.png"), b = join(d, "b.png"), pdf = join(d, "r.pdf");
  writeFileSync(a, PNG); writeFileSync(b, PNG); writeFileSync(pdf, "%PDF-1.4\n");
  const { s, did } = store(d);
  assert.equal(s.add("local-one", [a, pdf, "relative.png", 7, ""]), true);
  assert.equal(s.add("NOT A CHAT", [b]), false);
  const NO = { ok: false, error: "not a file this chat sent" };
  for (const [chat, p] of [["local-one", b], ["local-two", a], ["local-one", "a.png"], ["local-one", ""], ["local-one", d + "/../" + d.split("/").pop() + "/b.png"]]) {
    assert.deepEqual(s.read({ chat, path: p }), NO, chat + " " + p);
    assert.deepEqual(await s.open({ chat, path: p }), NO);
    assert.deepEqual(s.show({ chat, path: p }), NO);
  }
  assert.deepEqual(did, []);
  // (Its own: read, open, show.)
  const r = s.read({ chat: "local-one", path: a });
  assert.equal(r.ok, true);
  assert.equal(r.url, "data:image/png;base64," + PNG.toString("base64"));
  assert.deepEqual(await s.open({ chat: "local-one", path: pdf }), { ok: true });
  assert.deepEqual(s.show({ chat: "local-one", path: pdf }), { ok: true });
  assert.deepEqual(did, ["open:" + pdf, "show:" + pdf]);
  // (A same path written another way is the same path.)
  assert.equal(s.read({ chat: "local-one", path: d + "/./a.png" }).ok, true);
  // check: the chat's own paths only, true while there.
  assert.deepEqual(s.check({ chat: "local-one", paths: [a, b, pdf] }), { ok: true, paths: { [a]: true, [pdf]: true } });
});

test("SN2 the size cap: a picture over 20 MB is not read for the page; only pictures are read at all", () => {
  const d = tmp("sn2");
  const big = join(d, "big.png"), ok = join(d, "ok.webp"), pdf = join(d, "r.pdf");
  const fd = openSync(big, "w"); ftruncateSync(fd, READ_MAX + 1); closeSync(fd);
  writeFileSync(ok, PNG); writeFileSync(pdf, "%PDF-1.4\n");
  const { s } = store(d);
  s.add("local-one", [big, ok, pdf]);
  assert.equal(READ_MAX, 20 * 1024 * 1024);
  const r = s.read({ chat: "local-one", path: big });
  assert.equal(r.ok, false); assert.equal(r.big, true); assert.match(r.error, /over 20 MB/);
  assert.equal(s.read({ chat: "local-one", path: ok }).type, "image/webp");
  assert.deepEqual(s.read({ chat: "local-one", path: pdf }), { ok: false, error: "only a picture is shown in the chat" });
  assert.deepEqual(["a.png", "a.JPG", "a.jpeg", "a.gif", "a.webp", "a.svg", "a.pdf"].map(pictureType), ["image/png", "image/jpeg", "image/jpeg", "image/gif", "image/webp", "", ""]);
});

test("SN3 a file deleted since, or a link put in its place, is \"File no longer there\"; nothing is opened through the link", async () => {
  const d = tmp("sn3");
  const a = join(d, "a.png"), secret = join(d, "secret.png");
  writeFileSync(a, PNG); writeFileSync(secret, PNG);
  const { s, did } = store(d);
  s.add("local-one", [a]);
  unlinkSync(a);
  assert.deepEqual(s.check({ chat: "local-one", paths: [a] }), { ok: true, paths: { [a]: false } });
  assert.equal(s.read({ chat: "local-one", path: a }).gone, true);
  assert.equal((await s.open({ chat: "local-one", path: a })).gone, true);
  symlinkSync(secret, a);
  assert.equal(s.read({ chat: "local-one", path: a }).gone, true);
  assert.equal(s.show({ chat: "local-one", path: a }).gone, true);
  assert.deepEqual(did, []);
});

test("SN4 kept on disk: a chat reopened after the app restarts still opens its files; each chat keeps at most 500 paths", () => {
  const d = tmp("sn4");
  const a = join(d, "a.png");
  writeFileSync(a, PNG);
  store(d).s.add("local-one", [a]);
  const again = store(d).s;
  assert.equal(again.read({ chat: "local-one", path: a }).ok, true);
  const many = Array.from({ length: 520 }, (_, k) => join(d, "f" + k + ".png"));
  again.add("local-one", many);
  const kept = JSON.parse(readFileSync(join(d, "state", "sent-files.json"), "utf8"))["local-one"];
  assert.equal(kept.length, 500);
  assert.equal(kept[499], many[519]);
  assert.equal(kept.includes(a), false);
  rmSync(d, { recursive: true, force: true });
});

test("SN5 the wiring: the runner's \"sent\" message is kept for that runner's own chat; the page's calls are the app's own frame only", () => {
  const local = readFileSync(new URL("../local.js", import.meta.url), "utf8");
  // (A private chat's are not kept, 2026-12-19: `&& !priv`, private-1219.test.mjs.)
  assert.match(local, /else if \(m\.type === "sent" && typeof onSent === "function"(?: && !priv)?\) \{ try \{ onSent\(\{ chat, paths:/);
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  for (const ch of ["sent:read", "sent:open", "sent:show", "sent:check"]) assert.match(main, new RegExp('ipcMain\\.handle\\("' + ch + '", allowed\\('));
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.build.files.includes("sent-files.js"));
});
