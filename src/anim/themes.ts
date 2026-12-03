/**
 * Themes: optional seasonal art that stands in for some of the standard sprites while
 * themes are enabled (menu bar → Enable Themes, `clawdbox themes on`, POST /themes?enabled=1).
 *
 * A theme only overrides the states it draws; everything else stays the standard Clawd.
 * The panel's states, timing and priorities never change, only what a state looks like.
 * Which theme shows when is the calendar's business (calendar.ts): by date, no updates needed.
 */
import { Anim, Rgb, State } from './types.js';
import { Canvas, BLACK } from './canvas.js';
import { CalendarRule, DEFAULT_CALENDAR, themeOn } from './calendar.js';

export interface Theme {
  /** Stable id, used in settings and /state. */
  name: string;
  /** Shown in the menu bar. */
  label: string;
  /** The states this theme redraws. */
  sprites(): Partial<Record<State, Anim>>;
}

/* ---------- Christmas ---------- */

const ORANGE: Rgb = [0xd9, 0x6f, 0x4f];
const WHITE: Rgb = [0xff, 0xff, 0xff];
const SNOW: Rgb = [0xc8, 0xd8, 0xf0]; // falling flakes, a touch dimmer than the hat trim
const GROUND: Rgb = [0x90, 0xa8, 0xd0]; // settled snow
const SANTA: Rgb = [0xe0, 0x20, 0x20];
const PINE: Rgb = [0x10, 0x90, 0x30];
const PINE_DARK: Rgb = [0x08, 0x60, 0x20];
const TRUNK: Rgb = [0x6a, 0x40, 0x20];
const STAR: Rgb = [0xff, 0xd0, 0x10];
const STAR_DIM: Rgb = [0xa0, 0x80, 0x08];
const GIFT: Rgb = [0x30, 0x60, 0xe8];
const RIBBON: Rgb = [0xff, 0xcc, 0x10];

/** Fairy-light colours; each bulb steps through these, offset so neighbours differ. */
const LIGHTS: Rgb[] = [
  [0xff, 0x30, 0x30],
  [0xff, 0xcc, 0x10],
  [0x30, 0xa0, 0xff],
  [0xff, 0x60, 0xd0],
];

const PAL: Record<string, Rgb> = { O: ORANGE, K: BLACK, W: WHITE, R: SANTA, G: PINE, g: PINE_DARK, H: TRUNK, B: GIFT, Y: RIBBON };

/** Clawd facing you (the standard idle pose), 12 wide. */
const CLAWD = [
  '..OOOOOOOO..',
  '..OKOOOOKO..',
  'OOOOOOOOOOOO',
  'OOOOOOOOOOOO',
  '..OOOOOOOO..',
  '..OOOOOOOO..',
  '..O.O..O.O..',
  '..O.O..O.O..',
];
const CLAWD_BLINK = CLAWD.map((r, i) => (i === 1 ? '..OOOOOOOO..' : r));

/** Santa hat, sat on the head (rows 3-6); the tip flops left to a white bobble. */
const HAT = ['W.RRR.......', 'WRRRRR......', '..RRRRRR....', '..WWWWWWWW..'];

/** The tree, columns 10-15: star (drawn separately) at the top, tiers, trunk, a present. */
const TREE = [
  '....', // star rows 0-2 are drawn by `star`
  '',
  '',
  '..G...',
  '.GGG..',
  '..G...',
  '.GGG..',
  'GGGGG.',
  '.GGG..',
  'GGGGG.',
  'GgGGG.',
  'GGGGG.',
  '..H...',
  '.BYB..',
  '.BYB..',
].map((r) => r.padEnd(6, '.'));
const TREE_X = 10;

/** Fairy lights on the tree, as [x, y]; every one is on a pine pixel. */
const BULBS: [number, number][] = [
  [11, 4],
  [13, 6],
  [10, 7],
  [12, 8],
  [14, 7],
  [11, 9],
  [13, 10],
  [14, 11],
  [10, 11],
];

/** Snowflakes as [x, row at frame 0]; they fall a row a frame and wrap every 8 rows, so the loop is seamless. */
const FLAKES: [number, number][] = [
  [1, 0],
  [5, 2],
  [8, 5],
  [3, 6],
  [0, 4],
  [9, 1],
  [6, 7],
];

function star(c: Canvas, bright: boolean) {
  const s = bright ? STAR : STAR_DIM;
  c.set(12, 0, s);
  c.set(11, 1, s);
  c.set(12, 1, bright ? WHITE : s);
  c.set(13, 1, s);
  c.set(12, 2, s);
}

/** Clawd in a Santa hat beside a twinkling Christmas tree, snow falling. */
export function christmasIdle(): Anim {
  const FRAMES = 8;
  const FEET = 14;
  const clawdTop = FEET - CLAWD.length + 1;
  const frames = [];
  for (let i = 0; i < FRAMES; i++) {
    const c = new Canvas();
    // snow first: Clawd and the tree stand in front of it
    for (const [x, y0] of FLAKES) {
      for (const y of [(y0 + i) % 8, ((y0 + i) % 8) + 8]) c.set(x, y, SNOW);
    }
    c.rect(0, 15, 16, 1, GROUND);
    c.blit(i === 5 ? CLAWD_BLINK : CLAWD, 0, clawdTop, PAL);
    c.blit(HAT, 0, clawdTop - 4, PAL);
    c.blit(TREE, TREE_X, 0, PAL);
    star(c, i % 4 !== 3);
    BULBS.forEach(([x, y], j) => c.set(x, y, LIGHTS[(j + Math.floor(i / 2)) % LIGHTS.length]));
    frames.push({ ms: 250, pixels: c.pixels() });
  }
  return { name: 'idle', frames };
}

/* ---------- shared bits for the other themes ---------- */

/** Clawd's feet are on this row in every standard pose; themes keep them there. */
const FEET = 14;
const CLAWD_TOP = FEET - CLAWD.length + 1;

/** Clawd at column `x`, his head on row `top` (blinks when `blink`). */
function clawd(c: Canvas, x: number, top = CLAWD_TOP, blink = false) {
  c.blit(blink ? CLAWD_BLINK : CLAWD, x, top, PAL);
}

/** A loop of `n` frames of `ms` each, drawn by `draw(canvas, frame)`. */
function loop(n: number, ms: number, draw: (c: Canvas, i: number) => void): Anim {
  const frames = [];
  for (let i = 0; i < n; i++) {
    const c = new Canvas();
    draw(c, i);
    frames.push({ ms, pixels: c.pixels() });
  }
  return { name: 'idle', frames };
}

const GOLD: Rgb = [0xff, 0xc8, 0x20];
const GOLD_DIM: Rgb = [0x90, 0x70, 0x10];
const PINK: Rgb = [0xff, 0x60, 0xa0];
const PINK_DIM: Rgb = [0x90, 0x30, 0x60];
const RED: Rgb = [0xff, 0x20, 0x40];
const GRASS: Rgb = [0x30, 0xa0, 0x30];

/* ---------- New Year ---------- */

/** A low party hat, on Clawd's head (columns 4-7 of him). */
const PARTY_HAT = ['.YP.', 'PPYP'];
const MATCH: Rgb = [0x8a, 0x5a, 0x30];
const FLAME: Rgb[] = [
  [0xff, 0xa0, 0x10],
  [0xff, 0xe0, 0x40],
];
const ROCKET: Rgb = [0xe0, 0x20, 0x20];
const SMOKE: Rgb = [0x90, 0x90, 0x90];
const SPARK_COLS: Rgb[] = [GOLD, [0x40, 0xc0, 0xff], PINK, [0x60, 0xff, 0x60]];
/** Clawd mid-trot: the other pair of legs forward. */
const CLAWD_STEP = CLAWD.map((r, i) => (i === 6 ? '...O.O..O.O.' : i === 7 ? '..O.O..O.O..' : r));

/** Full-height HNY filling the panel's width (rows 4-10): H is 4 wide, N and Y 5, one column apart. */
const HNY_BIG: { x: number; rows: string[] }[] = [
  { x: 0, rows: ['X..X', 'X..X', 'X..X', 'XXXX', 'X..X', 'X..X', 'X..X'] },
  { x: 5, rows: ['X...X', 'XX..X', 'XX..X', 'X.X.X', 'X..XX', 'X..XX', 'X...X'] },
  { x: 11, rows: ['X...X', 'X...X', '.X.X.', '..X..', '..X..', '..X..', '..X..'] },
];
const HNY_TOP = 4;
/** Where the rocket bursts: above the middle of the HNY. */
const BURST: [number, number] = [8, 4];

/** Clawd in his party hat at column `x` (he may be partly off the left edge). */
function partyClawd(c: Canvas, x: number, pose: readonly string[] = CLAWD) {
  c.blit(pose, x, CLAWD_TOP, PAL);
  c.blit(PARTY_HAT, x + 4, CLAWD_TOP - 2, { P: PINK, Y: GOLD });
}

/** The rocket standing ready: nose on row 10, fins on row 13, its stick and fuse on row 14. */
function rocketOnStand(c: Canvas) {
  c.set(14, 10, GOLD);
  c.rect(14, 11, 1, 3, ROCKET);
  c.set(14, 12, WHITE);
  c.set(13, 13, ROCKET);
  c.set(15, 13, ROCKET);
  c.set(14, 14, MATCH);
}

/** The rocket in flight, nose at (x, y), travelling up and to the left, a fading trail behind. */
function rocketFlying(c: Canvas, x: number, y: number) {
  c.set(x + 2, y + 3, GOLD_DIM);
  c.set(x + 2, y + 4, GOLD_DIM);
  c.set(x + 1, y + 2, GOLD);
  c.set(x + 1, y + 1, ROCKET);
  c.set(x, y, WHITE);
}

/** The big HNY; a white shimmer runs down column `sweep`, and `dim` is for it forming and fading. */
function hnyBig(c: Canvas, shift: number, sweep = -9, dim = false) {
  HNY_BIG.forEach((letter, l) => {
    const col = SPARK_COLS[(l + shift) % SPARK_COLS.length];
    letter.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== 'X') continue;
        const px = letter.x + x;
        c.set(px, HNY_TOP + y, px === sweep ? WHITE : dim ? [col[0] >> 1, col[1] >> 1, col[2] >> 1] : col);
      }
    });
  });
}

/** A little firework at (x, y): `phase` 0 a spark, 1 a plus, 2 a cross fading. */
function pop(c: Canvas, x: number, y: number, phase: number, col: Rgb) {
  if (phase === 0) c.set(x, y, WHITE);
  if (phase === 1) {
    c.set(x, y, WHITE);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      c.set(x + dx, y + dy, col);
  }
  if (phase === 2)
    for (const [dx, dy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ])
      c.set(x + dx, y + dy, [col[0] >> 1, col[1] >> 1, col[2] >> 1]);
}

/**
 * Clawd trots on in a party hat, strikes a match and lights a rocket. It shoots up; as it bursts
 * he vanishes in a puff, and the sparks become a big HNY that shimmers while little fireworks pop
 * around it. Then it fades and he trots on again. About 5.5 s.
 */
export function newYearIdle(): Anim {
  const [bx, by] = BURST;
  const ring = (c: Canvas, pts: [number, number][], cols: Rgb[]) =>
    pts.forEach(([dx, dy], k) => c.set(bx + dx, by + dy, cols[k % cols.length]));
  const steps: [number, (c: Canvas) => void][] = [];
  const step = (ms: number, draw: (c: Canvas) => void) => steps.push([ms, draw]);

  // trot on from the left
  for (const [k, x] of [-10, -8, -6, -4, -2, 0].entries()) {
    step(160, (c) => (rocketOnStand(c), partyClawd(c, x, k % 2 ? CLAWD_STEP : CLAWD)));
  }
  // strike the match, light the fuse, let it fizz
  step(350, (c) => (rocketOnStand(c), partyClawd(c, 0), c.set(12, 10, MATCH), c.set(12, 9, FLAME[0])));
  step(250, (c) => (rocketOnStand(c), partyClawd(c, 0), c.set(12, 10, MATCH), c.set(12, 9, FLAME[1]), c.set(14, 14, FLAME[1])));
  step(
    250,
    (c) => (rocketOnStand(c), partyClawd(c, 0, CLAWD_BLINK), c.set(14, 14, WHITE), c.set(13, 15, FLAME[0]), c.set(15, 15, FLAME[1])),
  );
  // whoosh: Clawd watches it go
  step(150, (c) => (rocketFlying(c, 13, 8), c.set(14, 14, SMOKE), partyClawd(c, 0)));
  step(150, (c) => (rocketFlying(c, 11, 6), c.set(14, 13, SMOKE), partyClawd(c, 0)));
  // bang, and Clawd goes in a puff
  step(
    150,
    (c) => (
      c.set(bx, by, WHITE),
      ring(
        c,
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ],
        [GOLD],
      ),
      partyClawd(c, 0)
    ),
  );
  step(150, (c) => {
    c.set(bx, by, WHITE);
    ring(
      c,
      [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ],
      SPARK_COLS,
    );
    // the puff where Clawd stood
    for (const [x, y] of [
      [3, 9],
      [6, 8],
      [8, 10],
      [4, 12],
      [7, 13],
      [2, 11],
      [9, 12],
      [5, 10],
    ])
      c.set(x, y, y % 2 ? WHITE : SMOKE);
  });
  step(150, (c) => {
    ring(
      c,
      [
        [5, 0],
        [-5, 0],
        [0, 4],
        [0, -4],
        [4, 3],
        [-4, 3],
        [4, -3],
        [-4, -3],
        [7, 1],
        [-7, 1],
        [2, 5],
        [-2, 5],
      ],
      SPARK_COLS,
    );
    for (const [x, y] of [
      [2, 8],
      [10, 9],
      [5, 14],
      [1, 13],
    ])
      c.set(x, y, SMOKE);
  });
  // the sparks settle into HNY
  step(200, (c) => hnyBig(c, 0, -9, true));
  // HNY shimmers, little fireworks popping above and below it in turn
  const pops: [number, number, Rgb][] = [
    [2, 1, GOLD],
    [13, 13, [0x40, 0xc0, 0xff]],
    [8, 1, PINK],
    [3, 13, [0x60, 0xff, 0x60]],
  ];
  for (let i = 0; i < 12; i++) {
    step(250, (c) => {
      hnyBig(c, Math.floor(i / 4), i < 8 ? i * 2 : -9);
      const [px, py, col] = pops[Math.floor(i / 3) % pops.length];
      pop(c, px, py, i % 3, col);
    });
  }
  step(300, (c) => hnyBig(c, 2, -9, true));
  return {
    name: 'idle',
    frames: steps.map(([ms, draw]) => {
      const c = new Canvas();
      draw(c);
      return { ms, pixels: c.pixels() };
    }),
  };
}

/* ---------- Valentine's Day ---------- */

const HEART_BIG = ['.R.R.', 'RRRRR', 'RRRRR', '.RRR.', '..R..'];
const HEART_SMALL = ['.....', '.R.R.', '.RRR.', '..R..'];
const HEART_TINY = ['P.P', '.P.'];
/** Little hearts drifting up behind Clawd: [x, row at frame 0]; up a row a frame, every 8 rows. */
const FLOATERS: [number, number][] = [
  [0, 1],
  [4, 5],
  [8, 2],
  [12, 6],
];

/** Clawd, rosy-cheeked, beside a beating heart while little hearts float up. */
export function valentinesIdle(): Anim {
  // lub-dub, then rest
  const beat = [true, false, true, false, false, false, false, false];
  return loop(8, 200, (c, i) => {
    for (const [x, y0] of FLOATERS) c.blit(HEART_TINY, x, (((y0 - i) % 8) + 8) % 8, { P: PINK_DIM });
    clawd(c, 0, CLAWD_TOP, i === 5);
    c.set(2, CLAWD_TOP + 1, PINK); // rosy cheeks
    c.set(9, CLAWD_TOP + 1, PINK);
    if (beat[i]) {
      c.blit(HEART_BIG, 11, 11, { R: RED });
      c.set(12, 12, PINK); // a shine
    } else c.blit(HEART_SMALL, 11, 11, { R: RED });
  });
}

/* ---------- Easter ---------- */

const EAR_W: Rgb = [0xf0, 0xf0, 0xf0];
const EAR_PINK: Rgb = [0xff, 0x90, 0xb0];
/** Bunny ears over Clawd's head (he stands at x 0); `flop` bends the right one over. */
const EARS = ['...WW..WW...', '...WP..PW...', '...WP..PW...', '...WW..WW...'];
const EARS_FLOP = ['...WW....WW.', '...WP...PW..', '...WP..PW...', '...WW..WW...'];
const EGG_PAL: Record<string, Rgb> = {
  B: [0x40, 0x80, 0xff],
  W: [0xf0, 0xf0, 0xf0],
  P: PINK,
  Y: GOLD,
  C: [0xff, 0x80, 0x10], // the chick's beak
  K: BLACK,
};
/** The egg at columns 12-15, rows 10-14: still, rocking, then hatched with a chick. */
const EGG = ['.BB.', 'BPPB', 'WBBW', 'BPPB', '.BB.'];
const EGG_LEFT = ['BB..', 'BPPB', 'WBBW', 'BPPB', '.BB.'];
const EGG_RIGHT = ['..BB', 'BPPB', 'WBBW', 'BPPB', '.BB.'];
const EGG_HATCHED = ['.YY.', 'YKYC', 'WYYW', 'BPPB', '.BB.'];

/** Clawd in bunny ears on the grass; one egg rocks, cracks, and a chick pops out. */
export function easterIdle(): Anim {
  const eggs = [EGG, EGG_LEFT, EGG, EGG_RIGHT, EGG, EGG_LEFT, EGG_HATCHED, EGG_HATCHED];
  return loop(8, 250, (c, i) => {
    // a little sun, its rays twinkling
    c.rect(14, 0, 2, 2, GOLD);
    c.set(i % 2 ? 13 : 12, i % 2 ? 0 : 1, GOLD_DIM);
    c.set(i % 2 ? 14 : 15, i % 2 ? 3 : 2, GOLD_DIM);
    c.rect(0, 15, 16, 1, GRASS);
    c.set(11, 14, GRASS);
    c.set(15, 14, GRASS);
    c.set(0, 14, GRASS);
    clawd(c, 0, CLAWD_TOP, i === 4);
    c.blit(i === 6 || i === 7 ? EARS_FLOP : EARS, 0, CLAWD_TOP - 4, { W: EAR_W, P: EAR_PINK });
    c.blit(eggs[i], 12, 10, EGG_PAL);
  });
}

/* ---------- Ramadan ---------- */

const MOON: Rgb = [0xff, 0xe0, 0x80];
const LANTERN: Rgb = [0xc8, 0x98, 0x20];
const GLOW: Rgb[] = [
  [0xff, 0x90, 0x20],
  [0xff, 0xb8, 0x40],
  [0xff, 0xa0, 0x30],
];
/** A crescent opening to the right. */
const CRESCENT = ['.MMM', 'MM..', 'M...', 'MM..', '.MMM'];
/** A hanging lantern (fanous) at columns 11-15; L is the glass, F the flame. */
const FANOUS = ['..Y..', '.YYY.', 'YYYYY', 'YLLLY', 'YLFLY', 'YLLLY', 'YYYYY', '.YYY.', '..Y..'];
/** Stars as [x, y, frame offset]; each one dims for a frame or two of the loop. */
const STARS: [number, number, number][] = [
  [7, 1, 0],
  [9, 4, 3],
  [0, 6, 5],
  [6, 5, 2],
];

/** Clawd under a crescent moon and twinkling stars, a lantern glowing beside him. */
export function ramadanIdle(): Anim {
  return loop(8, 250, (c, i) => {
    c.blit(CRESCENT, 1, 0, { M: MOON });
    for (const [x, y, k] of STARS) c.set(x, y, (i + k) % 4 === 0 ? GOLD_DIM : WHITE);
    clawd(c, 0, CLAWD_TOP, i === 6);
    c.blit(FANOUS, 11, 0, { Y: LANTERN, L: GLOW[i % 3], F: i % 2 ? WHITE : GOLD });
  });
}

/* ---------- Eid ---------- */

const FLAGS: Rgb[] = [[0x20, 0xb0, 0x50], GOLD, [0xf0, 0xf0, 0xf0]];
const STRING: Rgb = [0x80, 0x60, 0x20];
const BOX: Rgb = [0x20, 0xa0, 0x60];

/** Bunting across the top: a string on row 0, flags hanging from it, their tips swinging. */
function bunting(c: Canvas, i: number) {
  c.rect(0, 0, 16, 1, STRING);
  for (let f = 0; f < 5; f++) {
    const x = 1 + f * 3;
    const col = FLAGS[f % FLAGS.length];
    c.rect(x, 1, 2, 1, col);
    c.set(x + ((i + f) % 4 < 2 ? 0 : 1), 2, col);
  }
}

/** Clawd hopping for joy under bunting, a crescent and star and a present beside him. */
export function eidIdle(): Anim {
  const hop = [0, 0, 1, 1, 0, 0, 0, 0];
  const sparkle = [
    [11, 9],
    [14, 9],
    [12, 5],
    [10, 11],
  ];
  return loop(8, 200, (c, i) => {
    bunting(c, i);
    c.blit(['.MM', 'M..', 'M..', '.MM'], 12, 4, { M: GOLD });
    c.set(15, 5, i % 4 < 2 ? WHITE : GOLD_DIM);
    const [sx, sy] = sparkle[Math.floor(i / 2)];
    c.set(sx, sy, WHITE);
    clawd(c, 0, CLAWD_TOP - hop[i], i === 6);
    c.rect(12, 12, 3, 3, BOX);
    c.rect(13, 12, 1, 3, GOLD);
    c.rect(12, 13, 3, 1, GOLD);
    c.set(12, 11, GOLD);
    c.set(14, 11, GOLD);
  });
}

/* ---------- Halloween ---------- */

const HAT_PURPLE: Rgb = [0x80, 0x30, 0xc0];
const HAT_BAND: Rgb = [0x60, 0xd0, 0x40];
const PUMPKIN: Rgb = [0xff, 0x70, 0x00];
const STEM: Rgb = [0x30, 0x90, 0x20];
const FULL_MOON: Rgb = [0xf0, 0xe8, 0xb0];
const BAT: Rgb = [0x90, 0x90, 0xa8];
const CANDLE: Rgb[] = [
  [0xff, 0xe0, 0x40],
  [0xff, 0xa0, 0x10],
];
/** A witch's hat over Clawd's head (he stands at x 0), its tip bent over. */
const WITCH_HAT = ['......VV....', '.....VV.....', '....VVVV....', '....GGGG....', '.VVVVVVVVVV.'];
/** A jack-o'-lantern at columns 11-15; F is the candlelight in its face. */
const JACK = ['..S..', '.PPP.', 'PFPFP', 'PPPPP', 'PFFFP', '.PPP.'];
const BAT_UP = ['B...B', '.BBB.'];
const BAT_DOWN = ['.BBB.', 'B...B'];

/** Clawd in a witch's hat beside a flickering jack-o'-lantern; a bat flaps across the moon. */
export function halloweenIdle(): Anim {
  return loop(8, 200, (c, i) => {
    c.blit(['.MM.', 'MMMM', 'MMMM', '.MM.'], 12, 0, { M: FULL_MOON });
    c.set(13, 1, [0xc8, 0xc0, 0x90]); // a crater
    // the bat crosses two columns a frame, so it is back where it began after 8 frames
    const bat = i % 2 ? BAT_DOWN : BAT_UP;
    bat.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) if (row[dx] === 'B') c.set((2 * i + dx) % 16, 1 + dy, BAT);
    });
    clawd(c, 0, CLAWD_TOP, i === 5);
    c.blit(WITCH_HAT, 0, CLAWD_TOP - 5, { V: HAT_PURPLE, G: HAT_BAND });
    c.blit(JACK, 11, 9, { S: STEM, P: PUMPKIN, F: CANDLE[[0, 0, 1, 0, 1, 1, 0, 1][i]] });
  });
}

/* ---------- Diwali ---------- */

const DIYA: Rgb = [0xb0, 0x60, 0x18];
const DIYA_RIM: Rgb = [0xe8, 0xa0, 0x30];
const STICK: Rgb = [0x80, 0x80, 0x80];
const LIGHT_COLS: Rgb[] = [GOLD, [0xff, 0x40, 0x80], [0x40, 0xd0, 0xff], [0x60, 0xff, 0x60], [0xff, 0x80, 0x10]];
/** A clay lamp, five wide: rim and bowl, its flame drawn above the middle. */
const DIYA_ART = ['RDDDR', '.DDD.'];

/** The diya with its rim's top-left at (x, y), the flame flickering tall and short. */
function diya(c: Canvas, x: number, y: number, i: number) {
  c.blit(DIYA_ART, x, y, { R: DIYA_RIM, D: DIYA });
  c.set(x + 2, y - 1, i % 2 ? GOLD : [0xff, 0x90, 0x10]);
  if (i % 3 !== 1) c.set(x + 2, y - 2, i % 2 ? [0xff, 0x90, 0x10] : WHITE);
  if (i % 4 === 0) c.set(x + 2, y - 3, GOLD_DIM);
}

/** Clawd with a sparkler beside a glowing diya, a string of lights twinkling overhead. */
export function diwaliIdle(): Anim {
  // the sparkler's sparks: a plus and a cross in turn around its tip
  const tip: [number, number] = [14, 6];
  const plus: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const cross: [number, number][] = [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  return loop(8, 200, (c, i) => {
    // lights on a sagging string: every other column, row 1 or 2
    for (let x = 0; x < 16; x += 2) c.set(x, x % 4 === 2 ? 2 : 1, LIGHT_COLS[(x / 2 + i) % LIGHT_COLS.length]);
    clawd(c, 0, CLAWD_TOP, i === 5);
    c.set(12, 9, STICK);
    c.set(13, 8, STICK);
    c.set(13, 7, STICK);
    c.set(...tip, WHITE);
    (i % 2 ? cross : plus).forEach(([dx, dy], k) => c.set(tip[0] + dx, tip[1] + dy, k % 2 ? GOLD : WHITE));
    if (i % 4 === 0) c.set(tip[0] + 2 - (i % 8 ? 0 : 4), tip[1] - 2, GOLD_DIM); // a stray spark
    diya(c, 11, 13, i);
  });
}

/* ---------- Chinese New Year ---------- */

const LANTERN_RED: Rgb[] = [
  [0xe0, 0x10, 0x10],
  [0xff, 0x30, 0x20],
];
const CRACKER: Rgb = [0xd0, 0x10, 0x10];
const CRACKER_DARK: Rgb = [0x80, 0x08, 0x08];

/** A red lantern, rows 0-5: gold cap, round glowing body with a darker rib, gold base. */
const LANTERN_ART = ['.GGG.', '.RrR.', 'RRrRR', 'RRrRR', '.RrR.', '.GGG.'];

/** A red lantern centred on column `x`, glowing, its tassel (row 6) swinging. */
function redLantern(c: Canvas, x: number, i: number, phase: number) {
  const k = (i + phase) % 4;
  c.blit(LANTERN_ART, x - 2, 0, { G: GOLD, R: LANTERN_RED[k % 2], r: [0xa0, 0x08, 0x08] });
  c.set(x + [0, 1, 0, -1][k], 6, GOLD);
}

/** Clawd under two swaying red lanterns, a string of firecrackers popping beside him. */
export function chineseNewYearIdle(): Anim {
  const pops: [number, number][][] = [
    [[13, 13]],
    [
      [12, 12],
      [14, 14],
      [15, 12],
    ],
    [[14, 13]],
    [
      [12, 14],
      [15, 13],
      [13, 11],
    ],
  ];
  return loop(8, 200, (c, i) => {
    redLantern(c, 3, i, 0);
    redLantern(c, 9, i, 2);
    // the firecracker string, hanging from row 2 at column 14
    c.set(14, 2, GOLD);
    for (let y = 3; y <= 10; y++) c.set(y % 2 ? 13 : 15, y, y % 4 < 2 ? CRACKER : CRACKER_DARK);
    for (let y = 3; y <= 10; y++) c.set(14, y, GOLD_DIM);
    clawd(c, 0, CLAWD_TOP, i === 6);
    pops[i % 4].forEach(([x, y], k) => c.set(x, y, k === 0 ? WHITE : GOLD));
  });
}

/* ---------- the registry ---------- */

const idleTheme = (name: string, label: string, draw: () => Anim): Theme => ({ name, label, sprites: () => ({ idle: draw() }) });

/** Every theme, in the order the menu and docs list them. */
export const THEMES: Record<string, Theme> = {
  christmas: idleTheme('christmas', 'Christmas', christmasIdle),
  newyear: idleTheme('newyear', 'Happy New Year', newYearIdle),
  valentines: idleTheme('valentines', "Valentine's Day", valentinesIdle),
  easter: idleTheme('easter', 'Easter', easterIdle),
  ramadan: idleTheme('ramadan', 'Ramadan', ramadanIdle),
  eid: idleTheme('eid', 'Eid', eidIdle),
  diwali: idleTheme('diwali', 'Diwali', diwaliIdle),
  chinesenewyear: idleTheme('chinesenewyear', 'Chinese New Year', chineseNewYearIdle),
  halloween: idleTheme('halloween', 'Halloween', halloweenIdle),
};

/**
 * The theme in season on the local date of `now`, per `calendar` (see calendar.ts), or null
 * when none is: themes enabled out of season show the standard Clawd.
 */
export function activeTheme(now: Date = new Date(), calendar: readonly CalendarRule[] = DEFAULT_CALENDAR): Theme | null {
  const name = themeOn(now, calendar);
  return name ? (THEMES[name] ?? null) : null;
}

/** `base` with the theme's sprites laid over it (a new record; `base` is not changed). */
export function withTheme(base: Record<State, Anim>, theme: Theme | null): Record<State, Anim> {
  if (!theme) return base;
  const over = theme.sprites();
  const out = { ...base };
  for (const [s, a] of Object.entries(over) as [State, Anim][]) out[s] = { ...a, name: s };
  return out;
}
