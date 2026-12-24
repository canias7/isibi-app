// GLOOPY'S FIGURE (2026-12-24, instead of the yellow one): a small black shape with two eyes. Every Gloopy is black;
// its shape tells it from the others. The colours are in gloopy.css.
(function () {
'use strict';
const EYES = '<g class="gg-eyes"><rect x="50" y="30" width="7.5" height="19" rx="3.75" transform="rotate(-14 53.75 39.5)"/><rect x="68" y="28" width="7.5" height="19" rx="3.75" transform="rotate(-14 71.75 37.5)"/></g>';
const SHAPES = {
  round: 'M50 5A45 45 0 0 1 50 95A45 45 0 0 1 50 5Z',
  square: 'M32 8H68Q92 8 92 32V68Q92 92 68 92H32Q8 92 8 68V32Q8 8 32 8Z',
  hexagon: 'M43 6.5Q50 2.5 57 6.5L84 22Q91 26 91 34V66Q91 74 84 78L57 93.5Q50 97.5 43 93.5L16 78Q9 74 9 66V34Q9 26 16 22Z',
  flower: 'M50.0 11.0A22 22 0 0 1 83.8 30.5A22 22 0 0 1 83.8 69.5A22 22 0 0 1 50.0 89.0A22 22 0 0 1 16.2 69.5A22 22 0 0 1 16.2 30.5A22 22 0 0 1 50.0 11.0Z',
  drop: 'M44 6Q50 0 56 6Q89 38 89 59A39 37 0 0 1 11 59Q11 38 44 6Z',
  pill: 'M34 18H66A32 32 0 0 1 66 82H34A32 32 0 0 1 34 18Z',
};
window.gloopyHTML = function (h, shape) {
  const s = Object.prototype.hasOwnProperty.call(SHAPES, shape) ? shape : 'round';
  return '<svg class="st-gloopy" data-shape="' + s + '" viewBox="0 0 100 100" width="' + h + '" height="' + h + '" aria-hidden="true" focusable="false"><path class="gg-body" d="' + SHAPES[s] + '"/>' + EYES + '</svg>';
};
})();
