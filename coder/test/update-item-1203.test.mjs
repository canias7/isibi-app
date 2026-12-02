// The desktop app's update item in the sidebar (2026-12-03): drawn from a stubbed window.gofartherDesktop.update.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const SRC = read("update-item.js");

function load(bridge) {
  const box = { hidden: true, innerHTML: "", handlers: [], addEventListener(t, f) { if (t === "click") this.handlers.push(f); } };
  const window = bridge ? { gofartherDesktop: { update: bridge } } : {};
  const document = { readyState: "complete", getElementById: (id) => (id === "gfUpd" ? box : null), addEventListener() {} };
  vm.runInContext(SRC, vm.createContext({ window, document, Promise }));
  return { box, window };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
function stub(st) {
  const b = { st, fns: [], installs: 0, status: () => Promise.resolve(b.st), install() { b.installs++; }, onStatus(f) { b.fns.push(f); } };
  b.emit = (s) => b.fns.forEach((f) => f(s));
  return b;
}

test("UI1 available: Download update with the version", async () => {
  const { box } = load(stub({ state: "available", version: "0.1.42", percent: 0, manual: false }));
  await tick();
  assert.equal(box.hidden, false);
  assert.match(box.innerHTML, /<button type="button" class="gf-upd" data-upd>.*Download update<\/span><span class="gf-upd-v">0\.1\.42<\/span>/);
});

test("UI2 downloading: the percent and the bar", async () => {
  const { box } = load(stub({ state: "downloading", version: "0.1.42", percent: 45.4 }));
  await tick();
  assert.match(box.innerHTML, /class="gf-upd busy"/);
  assert.match(box.innerHTML, /Downloading update… 45%<div class="gf-upd-bar"><i style="width:45%"><\/i>/);
  assert.doesNotMatch(box.innerHTML, /data-upd/);
});

test("UI3 ready: Restart to update", async () => {
  const { box } = load(stub({ state: "ready", version: "0.1.42" }));
  await tick();
  assert.match(box.innerHTML, /class="gf-upd ready" data-upd>.*Restart to update/);
});

test("UI4 hidden with no bridge (a normal browser) and when the state is none", async () => {
  const a = load(null);
  await tick();
  assert.equal(a.box.hidden, true);
  assert.equal(a.box.innerHTML, "");
  const b = load(stub({ state: "none" }));
  await tick();
  assert.equal(b.box.hidden, true);
  assert.equal(b.box.innerHTML, "");
});

test("UI5 onStatus redraws; a click on the item calls install, a click elsewhere does not", async () => {
  const br = stub({ state: "none" });
  const { box } = load(br);
  await tick();
  br.emit({ state: "available", version: "0.2.0" });
  assert.equal(box.hidden, false);
  const hit = { target: { closest: (s) => (s === "[data-upd]" ? {} : null) } };
  const miss = { target: { closest: () => null } };
  box.handlers.forEach((f) => f(miss));
  assert.equal(br.installs, 0);
  box.handlers.forEach((f) => f(hit));
  assert.equal(br.installs, 1);
  br.emit({ state: "none" });
  assert.equal(box.hidden, true);
});

test("UI6 the page places it above the account row and loads it; light and dark styles exist", () => {
  const html = read("index.html");
  assert.ok(html.indexOf('id="gfUpd"') > html.indexOf('id="gfRecents"') && html.indexOf('id="gfUpd"') < html.indexOf('class="gf-me"'));
  assert.match(html, /<script src="\/update-item\.js" defer><\/script>/);
  assert.match(read("app.css"), /\.gf-upd\.ready \{/);
  assert.match(read("coder-dark.css"), /\.gf-upd/);
});
