// ONE APP, TWO PLACES (2026-12-22): Go Farther opens as a normal window whose page (gofarther.dev, coder/public/one-view.js) draws
// two icons at the top of its sidebar, Mates and Coder, and shows one or the other.
// No Electron in this file, so the tests run it.
"use strict";

/** The places, left to right. "assistant" is Mates. */
const PLACES = ["assistant", "coder"];
const FIRST = "coder";
const isPlace = (p) => PLACES.includes(p);

module.exports = { PLACES, FIRST, isPlace };
