// GLOOPY'S FIGURE (2026-12-24, instead of the yellow one): a small pixel critter of one colour, our own drawings. A Mate is black
// until its person picks one of the eight colours for it (2026-12-26). The first page and the sign-in card show each critter in a
// colour of its own (TINTS), as "cat own". Twelve rows of twelve squares: # is the body, * is an eye (white), @ is an eye that is black on white, o is white that
// stays (a nose, a mouth, spots). The eyes look at the pointer. The colours themselves and the blink are in gloopy.css.
(function () {
'use strict';
const CRITTERS = {
  drip: '......##..../.....##...../....####..../..########../.##########./.##**##**##./.##**##**##./.##########./############/############/##.####.####/....##...##.',
  cat: '............/##........##/###......###/############/############/#**######**#/#**######**#/#####oo#####/############/.##########./..########../............',
  dog: '............/.####..####./############/############/##**####**##/##**####**##/############/##.######.##/##.##oo##.##/...######.../....####..../............',
  bunny: '..##....##../..##....##../..##....##../..##....##../..########../.##########./.#*######*#./.#*######*#./.####oo####./.##########./.##########./..##....##..',
  bear: '.###....###./.##########./############/.##########./##**####**##/##**####**##/####oooo####/###oooooo###/####oooo####/.##########./..########../............',
  fox: '#..........#/##........##/###......###/############/############/##*######*##/##*######*##/#oo######oo#/.#oo####oo#./..#oo##oo#../...######.../....####....',
  mouse: '.###....###./#####..#####/#ooo#..#ooo#/#ooo####ooo#/############/.##########./.##*####*##./.##*####*##./.##########./..###oo###../...######.../....####....',
  pig: '##........##/############/############/##*######*##/##*######*##/############/###oooooo###/###o#oo#o###/###oooooo###/############/.##########./.##......##.',
  frog: '.###....###./#ooo#..#ooo#/#o@o#..#o@o#/#ooo####ooo#/############/############/##oooooooo##/############/.##########./############/##.######.##/##..####..##',
  owl: '#..........#/##.######.##/############/#ooo####ooo#/#o@o####o@o#/#ooo#oo#ooo#/#####oo#####/############/###o#oo#o###/##.######.##/.##########./...##..##...',
  penguin: '...######.../..########../..#*####*#../..#*####*#../..###oo###../..##oooo##../.##oooooo##./#.#oooooo#.#/#.#oooooo#.#/..#oooooo#../..########../.###....###.',
  chick: '.....##...../....####..../..########../.##########./.#**####**#./.#**####**#./.####oo####./#####oo#####/############/.##########./..########../...#....#...',
  bat: '#..........#/#...#..#...#/##..####..##/###.####.###/############/####*##*####/####*##*####/############/#.########.#/#..######..#/....####..../.....##.....',
  fish: '............/....###...../...######..#/..########.#/.##*########/###*########/############/#oo######.##/.########..#/..######...#/....###...../............',
  whale: '.....#.#..../......#...../............/..######..#./.########.##/############/##*#########/##*#########/############/#ooo######../##########../.########...',
  octopus: '...######.../..########../.##########./.##########./.#**####**#./.#**####**#./.##########./############/##.##..##.##/#..#....#..#/#..#....#..#/#..##..##..#',
  crab: '##........##/#.#......#.#/#.#..##..#.#/###..##..###/.#.######.#./..########../.##**##**##./############/############/#.########.#/#.#.####.#.#/..#.#..#.#..',
  turtle: '............/....#####.../...###o###../..#o#####o#./..####o####./.#o#####o##./.###########/##oooooooo##/#*##########/######.###../.####..##.../..##...##...',
  snail: '............/......####../#.#..######./#.#.##oooo##/###.#o####o#/#*#.#o#oo#o#/###.#o#o##o#/###.#o#oooo#/###.##o#####/############/.###########/............',
  robot: '.....##...../.....##...../.##########./############/##**####**##/##**####**##/############/###oooooo###/.##########./..########../..##....##../..##....##..',
  alien: '...######.../.##########./############/############/#**######**#/#***####***#/##***##***##/.##**##**##./.##########./..########../...#oooo#.../....####....',
  ufo: '....####..../...######.../..########../..#*####*#../..#*####*#../.##########./############/#oo#oooo#oo#/############/.##########./..#......#../.#........#.',
  star: '.....##...../.....##...../....####..../....####..../############/.##########./..#*####*#../..#*####*#../..########../.##########./.###....###./##........##',
  cloud: '....###...../..######..../.#########../.##########./############/###*###*####/###*###*####/############/.##########./............/..#..#..#.../.#..#..#....',
  mushroom: '...######.../..########../.#oo####oo#./##oo####oo##/#####oo#####/#####oo#####/############/..########../..#*####*#../..#*####*#../..########../..########..',
  cactus: '....####..../...######.../...######.##/.#.#*##*#.##/##.#*##*#.##/##.#########/##.########./######oo##../.########.../...######.../...######.../..########..',
  pumpkin: '......##..../.....##...../..########../.##########./###*####*###/##**####**##/############/#o#o#oo#o#o#/##oooooooo##/###o#oo#o###/.##########./..########..',
  snowman: '...######.../...######.../.##########./...######.../..##*##*##../..########../...##oo##.../.##########./#####oo#####/############/.####oo####./..########..',
  mug: '..#..#..#.../...#..#...../..#..#..#.../............/#########.../###########./##**#**##.##/##**#**##..#/#########.##/###ooo#####./#########.../.#######....',
  computer: '############/#oooooooooo#/#oooooooooo#/#oo@oooo@oo#/#oo@oooo@oo#/#oooooooooo#/#oo######oo#/#oooooooooo#/############/....####..../..########../############',
  // Coder's own sign, </_, as one of them: for the sign-in page, not a figure to pick for a Mate.
  coder: '............/.##########./############/###o###o####/##o####o####/#o####o#####/##o##o######/###o#o##ooo#/############/############/############/.##########.',
};
// Which colour each critter has on the first page and the sign-in card (`data-tint`); one that is in no list here is black.
const TINTS = {
  blue: 'cat whale alien computer', pink: 'bunny pig mushroom', green: 'frog turtle cactus', purple: 'owl octopus bat',
  orange: 'fox crab pumpkin snail', teal: 'robot fish ufo penguin', gold: 'dog chick star bear', black: 'drip mouse cloud snowman mug coder',
};
const tintOf = (kind) => Object.keys(TINTS).find((t) => TINTS[t].split(' ').includes(kind)) || 'black';
// The colours a Mate can have, in the order New Mate shows them: black first.
const PICKS = ['black', 'pink', 'blue', 'teal', 'green', 'gold', 'orange', 'purple'];
window.gloopyTints = PICKS;
/** The colour picked for a Mate: kept in its look as `color: "pick-pink"`. (Older looks have a colour nobody picked, a plain word such
 *  as "blue": that one is black, as one without any.) */
window.gloopyTint = (look) => { const m = /^pick-([a-z]+)$/.exec((look && look.color) || ''); return m && PICKS.includes(m[1]) ? m[1] : 'black'; };
// Their names, in the order New Gloopy shows them.
window.gloopyCritters = Object.keys(CRITTERS).filter((k) => k !== 'coder');
// One path for all the squares of a kind, each row's neighbours as one piece and a hair taller, so no thin lines show
// between them at any size.
const squares = (rows, ch) => rows.map((r, y) => [...r.matchAll(new RegExp(ch + '+', 'g'))].map((m) => 'M' + m.index + ' ' + y + 'h' + m[0].length + 'v1.03h-' + m[0].length + 'z').join('')).join('');
/** `kind`: "cat" (black), "cat pink", or "cat own" (the colour it has on the first page). */
window.gloopyHTML = function (h, kind) {
  const [want, dye] = String(kind || '').split(' '); kind = want;
  const k = Object.prototype.hasOwnProperty.call(CRITTERS, kind) ? kind : 'drip', rows = CRITTERS[k].split('/');
  return '<svg class="st-gloopy" data-shape="' + k + '" data-tint="' + (dye === 'own' ? tintOf(k) : PICKS.includes(dye) ? dye : 'black') + '" style="--gg:-' + (Object.keys(CRITTERS).indexOf(k) * 1.7 % 9).toFixed(1) + 's" viewBox="-.5 -.5 13 13" width="' + h + '" height="' + h + '" aria-hidden="true" focusable="false"><g class="gg-jump"><g class="gg-idle gg-idle-' + Object.keys(CRITTERS).indexOf(k) % 3 + '"><path class="gg-body" d="' + squares(rows, '[#o*@]') + '"/><path class="gg-white" d="' + squares(rows, '[o@]') + '"/><g class="gg-eyes"><path class="gg-white gg-lid" d="' + squares(rows, '[*]') + '"/><path class="gg-pupil" d="' + squares(rows, '@') + '"/></g></g></g></svg>';
};
// THE EYES LOOK AT THE POINTER (2026-12-24): up to a square's width toward it, back to their own slow glances once it has
// been still a while, or where there is no mouse, or gone from the window. Not when the person asked for less motion.
(function look() {
  if (typeof document === 'undefined' || !document.addEventListener || !window.matchMedia) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let at = null, asked = false, rest = 0;
  const clear = () => { at = null; for (const g of document.querySelectorAll('svg.st-gloopy.is-looking')) { g.classList.remove('is-looking'); g.style.removeProperty('--ex'); g.style.removeProperty('--ey'); } };
  function turn() {
    asked = false; if (!at) return;
    for (const g of document.querySelectorAll('svg.st-gloopy')) {
      const r = g.getBoundingClientRect(); if (!r.width) continue;
      const dx = at[0] - r.left - r.width / 2, dy = at[1] - r.top - r.height / 2, d = Math.hypot(dx, dy) || 1, k = 0.95 * Math.min(1, d / (r.width * 0.8));
      g.style.setProperty('--ex', (dx / d * k).toFixed(2) + 'px'); g.style.setProperty('--ey', (dy / d * k).toFixed(2) + 'px'); g.classList.add('is-looking');
    }
  }
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || calm.matches) return;
    at = [e.clientX, e.clientY]; clearTimeout(rest); rest = setTimeout(clear, 4000);
    if (!asked) { asked = true; requestAnimationFrame(turn); }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { clearTimeout(rest); clear(); });
})();
})();
