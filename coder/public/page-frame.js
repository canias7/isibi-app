// INSIDE THE APP, NO SECOND BAR FROM THE FIRST PAINT (live test 2026-12-01, bug D: the Open in chat window showed a second
// "Go Farther" bar with a blank body for ~5 s, until page-view.js ran at the end of the body). Loaded in <head>, before the
// body is drawn: a framed view gets html.pv-in, whose CSS hides .pv-bar. In its own tab nothing changes.
(function () { var f = false; try { f = window.self !== window.top; } catch (e) { f = true; } if (f) document.documentElement.className += ' pv-in'; })();
