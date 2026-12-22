// THE RIGHT-CLICK MENU IN CODER'S WINDOW (2026-12-22, found while testing the app at its limits: Electron gives a page no menu of
// its own, so a right click on the message box, a selection or a link did nothing, and a word marked as misspelled could not be
// put right). The usual few: spelling, Cut, Copy, Paste, Select all, Copy link, Copy image. Where the page has its own menu (a
// chat, a file, the terminal) that one shows, never both: Electron doesn't tell of a right click the page has taken.
// No Electron in this file, so the tests run it.
"use strict";

/** Electron's `params` of the right click → the menu's items; none: no menu. `act(name, value)` does each one. */
function contextItems(params, act = () => {}) {
  const p = params || {}, f = p.editFlags || {}, sep = { type: "separator" }, out = [];
  const group = (...items) => { if (!items.length) return; if (out.length) out.push(sep); out.push(...items); };
  const it = (label, name, value, enabled = true) => ({ label, enabled, click: () => act(name, value) });
  if (p.isEditable && p.misspelledWord) {
    const s = (Array.isArray(p.dictionarySuggestions) ? p.dictionarySuggestions : []).slice(0, 5);
    group(...(s.length ? s.map((w) => it(w, "spell", w)) : [{ label: "No suggestions", enabled: false }]));
    group(it("Add to dictionary", "learn", p.misspelledWord));
  }
  const url = String(p.linkURL || "");
  if (/^https?:/i.test(url)) group(it("Copy link", "link", url));
  else if (/^mailto:/i.test(url)) group(it("Copy email address", "link", url.slice(7).split("?")[0]));
  if (p.mediaType === "image" && p.hasImageContents) group(it("Copy image", "image", { x: p.x, y: p.y }));
  if (p.isEditable) group(it("Cut", "cut", null, !!f.canCut), it("Copy", "copy", null, !!f.canCopy), it("Paste", "paste", null, !!f.canPaste), it("Select all", "selectAll", null, !!f.canSelectAll));
  else if (String(p.selectionText || "").trim()) group(it("Copy", "copy"));
  return out;
}

/** The menu on a page (`wc`) of a window. `text(s)` puts words on the clipboard. */
function contextMenu(wc, { Menu, window, text }) {
  wc.on("context-menu", (_e, params) => {
    const act = (name, v) => {
      try {
        if (name === "spell") wc.replaceMisspelling(v);
        else if (name === "learn") wc.session.addWordToSpellCheckerDictionary(v);
        else if (name === "link") text(v);
        else if (name === "image") wc.copyImageAt(v.x, v.y);
        else wc[name]();
      } catch { /* the page is gone */ }
    };
    const items = contextItems(params, act), w = window();
    if (items.length && w) Menu.buildFromTemplate(items).popup({ window: w });
  });
}

module.exports = { contextItems, contextMenu };
