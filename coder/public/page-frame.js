// INSIDE THE APP, NO SECOND BAR FROM THE FIRST PAINT (live test 2026-12-01, bug D: the Open in chat window showed a second
// "Go Farther" bar with a blank body for ~5 s, until page-view.js ran at the end of the body). Loaded in <head>, before the
// body is drawn: a framed view gets html.pv-in, whose CSS hides .pv-bar. In its own tab nothing changes.
(function () { var f = false; try { f = window.self !== window.top; } catch (e) { f = true; } if (f) document.documentElement.className += ' pv-in'; })();
// (Light or dark as the computer is, said where the app says it: the share box has the app's own styles, mate-skills.css.)
(function () { var d = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)'), say = function () { document.documentElement.dataset.theme = d.matches ? 'dark' : 'light'; }; if (!d) return; say(); if (d.addEventListener) d.addEventListener('change', say); })();
