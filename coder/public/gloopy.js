// GLOOPY'S FIGURE (2026-12-24, instead of the yellow one): a small black pixel critter, our own drawings. Every Gloopy is
// black; which critter it is tells it from the others. Twelve rows of twelve squares: # is black, o is white (eyes, a
// nose, a mouth, spots). The colours and the blink are in gloopy.css.
(function () {
'use strict';
const CRITTERS = {
  drip: '......##..../.....##...../....####..../..########../.##########./.##oo##oo##./.##oo##oo##./.##########./############/############/##.####.####/....##...##.',
  cat: '............/##........##/###......###/############/############/#oo######oo#/#oo######oo#/#####oo#####/############/.##########./..########../............',
  robot: '.....##...../.....##...../.##########./############/##oo####oo##/##oo####oo##/############/###oooooo###/.##########./..########../..##....##../..##....##..',
  bunny: '..##....##../..##....##../..##....##../..##....##../..########../.##########./.#o######o#./.#o######o#./.####oo####./.##########./.##########./..##....##..',
  mushroom: '...######.../..########../.#oo####oo#./##oo####oo##/#####oo#####/#####oo#####/############/..########../..#o####o#../..#o####o#../..########../..########..',
  octopus: '...######.../..########../.##########./.##########./.#oo####oo#./.#oo####oo#./.##########./############/##.##..##.##/#..#....#..#/#..#....#..#/#..##..##..#',
};
// One path for all the squares of a kind, each row's neighbours as one piece and a hair taller, so no thin lines show
// between them at any size.
const squares = (rows, ch) => rows.map((r, y) => [...r.matchAll(new RegExp(ch + '+', 'g'))].map((m) => 'M' + m.index + ' ' + y + 'h' + m[0].length + 'v1.03h-' + m[0].length + 'z').join('')).join('');
window.gloopyHTML = function (h, kind) {
  const k = Object.prototype.hasOwnProperty.call(CRITTERS, kind) ? kind : 'drip', rows = CRITTERS[k].split('/');
  return '<svg class="st-gloopy" data-shape="' + k + '" viewBox="-.5 -.5 13 13" width="' + h + '" height="' + h + '" aria-hidden="true" focusable="false"><path class="gg-body" d="' + squares(rows, '[#o]') + '"/><path class="gg-eyes" d="' + squares(rows, 'o') + '"/></svg>';
};
})();
