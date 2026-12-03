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

/**
 * `cultural`: a religious or cultural festival. Not everyone keeps it, so it is off until the user
 * ticks it (menu bar → Choose Themes); untagged themes are on until unticked. The tag only sets that
 * default: the menu lists every theme together.
 */
export type ThemeTag = 'cultural';

export interface Theme {
  /** Stable id, used in settings and /state. */
  name: string;
  /** Shown in the menu bar. */
  label: string;
  /** See ThemeTag. */
  tags: readonly ThemeTag[];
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

/** A sequence of [ms, draw] steps on fresh canvases: for themes that tell a little story. */
function story(steps: readonly (readonly [number, (c: Canvas) => void])[]): Anim {
  return {
    name: 'idle',
    frames: steps.map(([ms, draw]) => {
      const c = new Canvas();
      draw(c);
      return { ms, pixels: c.pixels() };
    }),
  };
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

const HEART_TINY = ['R.R', 'RRR', '.R.'];
const HEART_MID = ['.R.R.', 'RRRRR', '.RRR.', '..R..'];
const HEART_BIG = ['.RR.RR.', 'RRRRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...'];
const HEART_FULL = ['.RRR.RRR.', 'RRRRRRRRR', 'RRRRRRRRR', 'RRRRRRRRR', '.RRRRRRR.', '..RRRRR..', '...RRR...'];

/** A heart from `art`, centred on column `cx` with its top on row `y`, a white shine near its top left. */
function heart(c: Canvas, art: readonly string[], cx: number, y: number, col: Rgb = RED) {
  const x = cx - Math.floor(art[0].length / 2);
  c.blit(art, x, y, { R: col });
  if (art.length >= 4) c.set(x + 1, y + 1, WHITE);
}

/** Clawd, centred, blushing (and happy-eyed when `blink`). */
function blushingClawd(c: Canvas, blink = false) {
  clawd(c, 2, CLAWD_TOP, blink);
  c.set(4, CLAWD_TOP + 1, PINK);
  c.set(11, CLAWD_TOP + 1, PINK);
}

/**
 * Clawd blushes; a little heart pops out of him, rises and grows into a big heart that beats
 * twice, then bursts into small hearts that float away.
 */
export function valentinesIdle(): Anim {
  const CX = 8;
  /** the big heart bursts into three: [centre column, top row, colour] */
  const three: [number, number, Rgb][] = [
    [3, 2, PINK],
    [8, 0, RED],
    [13, 2, PINK],
  ];
  const drift = (c: Canvas, up: number, dim = false) =>
    three.forEach(([x, y, col]) => heart(c, HEART_MID, x + Math.sign(x - CX) * up, y - up, dim ? PINK_DIM : col));
  return story([
    [400, (c) => blushingClawd(c)],
    [250, (c) => (blushingClawd(c, true), c.set(CX, CLAWD_TOP - 1, PINK))],
    [250, (c) => (blushingClawd(c), heart(c, HEART_TINY, CX, 3, PINK))],
    [250, (c) => (blushingClawd(c), heart(c, HEART_MID, CX, 1))],
    // lub-dub, lub-dub
    [250, (c) => (blushingClawd(c), heart(c, HEART_FULL, CX, 0))],
    [180, (c) => (blushingClawd(c), heart(c, HEART_BIG, CX, 0))],
    [250, (c) => (blushingClawd(c), heart(c, HEART_FULL, CX, 0))],
    [450, (c) => (blushingClawd(c), heart(c, HEART_BIG, CX, 0))],
    [250, (c) => (blushingClawd(c, true), heart(c, HEART_FULL, CX, 0))],
    [180, (c) => (blushingClawd(c, true), heart(c, HEART_BIG, CX, 0))],
    [250, (c) => (blushingClawd(c), heart(c, HEART_FULL, CX, 0))],
    // it bursts into three hearts that drift up and away
    [
      150,
      (c) => (
        blushingClawd(c),
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [2, 2],
          [-2, 2],
          [2, -2],
          [-2, -2],
        ].forEach(([dx, dy]) => c.set(CX + dx, 3 + dy, WHITE))
      ),
    ],
    [300, (c) => (blushingClawd(c), drift(c, 0))],
    [300, (c) => (blushingClawd(c, true), drift(c, 1))],
    [300, (c) => (blushingClawd(c), drift(c, 2, true))],
    [400, (c) => blushingClawd(c)],
  ]);
}

/* ---------- Easter ---------- */

const EAR_W: Rgb = [0xf0, 0xf0, 0xf0];
const EAR_PINK: Rgb = [0xff, 0x90, 0xb0];
/** Bunny ears over Clawd's head (he stands at x 0); in the twitch the right one's tip leans out. */
const EARS = ['...WW..WW...', '...WP..PW...', '...WP..PW...', '...WW..WW...'];
const EARS_TWITCH = ['...WW...WW..', '...WP..PW...', '...WP..PW...', '...WW..WW...'];
const EGG_PAL: Record<string, Rgb> = {
  B: [0x40, 0x80, 0xff],
  Y: GOLD,
  P: PINK,
  W: WHITE,
  K: BLACK,
  C: [0xff, 0x80, 0x10], // the chick's beak
  H: [0xff, 0xe0, 0x30], // the chick
};
/** A big painted egg at columns 12-15, rows 8-14. */
const EGG_TOP = ['.BB.', 'BPPB', 'BBBB'];
const EGG_BOTTOM = ['YBYB', 'BBBB', 'BPPB', '.BB.'];
/** Crack lines across the middle, once it starts to hatch. */
const CRACK = ['W.W.', '.W.W'];

/** The egg, its top tipped `tilt` columns (-1, 0, 1) and lifted `lift` rows; `top` false once it has flown. */
function egg(c: Canvas, o: { tilt?: number; lift?: number; top?: boolean; cracked?: boolean }) {
  c.blit(EGG_BOTTOM, 12, 11, EGG_PAL);
  if (o.cracked) c.blit(CRACK, 12, 10 - (o.lift ?? 0) + 1 - 1, EGG_PAL);
  if (o.top !== false) c.blit(EGG_TOP, 12 + (o.tilt ?? 0), 8 - (o.lift ?? 0), EGG_PAL);
}

/** The chick standing in the bottom half of its shell, `up` rows higher, beak open when `cheep`. */
function chick(c: Canvas, up = 0, cheep = false) {
  c.blit(['.HH.', 'HKHC', '.HH' + (cheep ? 'C' : '.'), 'HHHH'], 12, 8 - up, EGG_PAL);
  c.blit(['W.W.', 'BBBB', 'BPPB', '.BB.'], 12, 11, EGG_PAL);
}

/** The grass, the sun, and Clawd in bunny ears. */
function easterScene(c: Canvas, o: { blink?: boolean; twitch?: boolean } = {}) {
  c.rect(14, 0, 2, 2, GOLD);
  c.set(13, 0, GOLD_DIM);
  c.set(15, 2, GOLD_DIM);
  c.rect(0, 15, 16, 1, GRASS);
  c.set(0, 14, GRASS);
  c.set(11, 14, GRASS);
  clawd(c, 0, CLAWD_TOP, o.blink);
  c.blit(o.twitch ? EARS_TWITCH : EARS, 0, CLAWD_TOP - 4, { W: EAR_W, P: EAR_PINK });
}

/** Clawd in bunny ears beside a painted egg: it rocks, cracks, its top flies off and a chick pops out to cheep. */
export function easterIdle(): Anim {
  return story([
    [500, (c) => (easterScene(c), egg(c, {}))],
    [200, (c) => (easterScene(c), egg(c, { tilt: -1 }))],
    [200, (c) => (easterScene(c), egg(c, {}))],
    [200, (c) => (easterScene(c), egg(c, { tilt: 1 }))],
    [400, (c) => (easterScene(c, { twitch: true }), egg(c, { cracked: true }))],
    [200, (c) => (easterScene(c, { twitch: true }), egg(c, { tilt: -1, cracked: true }))],
    [200, (c) => (easterScene(c), egg(c, { tilt: 1, cracked: true }))],
    // pop! the top flies off and the chick is there
    [200, (c) => (easterScene(c, { blink: true }), chick(c), c.blit(EGG_TOP, 13, 4, EGG_PAL))],
    [200, (c) => (easterScene(c), chick(c), c.blit(['BB', 'BB'], 14, 2, EGG_PAL))],
    [300, (c) => (easterScene(c), chick(c, 0, true))],
    [250, (c) => (easterScene(c), chick(c, 1))],
    [300, (c) => (easterScene(c, { twitch: true }), chick(c, 0, true))],
    [250, (c) => (easterScene(c), chick(c, 1, true))],
    [600, (c) => (easterScene(c, { blink: true }), chick(c))],
  ]);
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
const CONFETTI: Rgb[] = [GOLD, [0x20, 0xd0, 0x60], PINK, [0x40, 0xc0, 0xff], WHITE];
/** A crescent at columns 12-14, rows 4-8 (clear of the bunting), opening to the right; its star twinkles just clear of it. */
const EID_CRESCENT = ['.MM', 'M..', 'M..', 'M..', '.MM'];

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

/** Clawd jumping for joy under swinging bunting and a crescent and star, confetti falling. */
export function eidIdle(): Anim {
  // two jumps then a breather: how high he is in each frame
  const hop = [0, 1, 2, 1, 0, 1, 2, 1, 0, 0, 0, 0];
  /** confetti as [x, row at frame 0, colour]; it falls a row a frame and wraps every 12 rows (rows 3-14) */
  const bits: [number, number, number][] = [
    [1, 0, 0],
    [4, 5, 1],
    [7, 9, 2],
    [9, 2, 3],
    [12, 10, 4],
    [3, 7, 3],
    [14, 1, 2],
  ];
  return loop(12, 180, (c, i) => {
    bunting(c, i);
    for (const [x, y0, k] of bits) c.set(x, 3 + ((y0 + i) % 12), CONFETTI[k]);
    c.blit(EID_CRESCENT, 12, 4, { M: GOLD });
    c.set(15, 6, i % 4 < 2 ? WHITE : GOLD_DIM); // the star twinkles
    clawd(c, 0, CLAWD_TOP - hop[i], hop[i] === 2);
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
const CRACKER: Rgb = [0xe0, 0x10, 0x10];
const CORD: Rgb = [0xc0, 0x90, 0x20];
const SMOKE_GREY: Rgb = [0x80, 0x80, 0x80];

/** A red lantern, rows 0-5: gold cap, round glowing body with a darker rib, gold base. */
const LANTERN_ART = ['.GGG.', '.RrR.', 'RRrRR', 'RRrRR', '.RrR.', '.GGG.'];

/** A red lantern centred on column `x`, glowing, its tassel (row 6) swinging. */
function redLantern(c: Canvas, x: number, i: number, phase: number) {
  const k = (i + phase) % 4;
  c.blit(LANTERN_ART, x - 2, 0, { G: GOLD, R: LANTERN_RED[k % 2], r: [0xa0, 0x08, 0x08] });
  c.set(x + [0, 1, 0, -1][k], 6, GOLD);
}

/** Firecrackers on a cord down column 14, one every two rows from row 4; the bottom ones go first. */
const CRACKER_ROWS = [4, 6, 8, 10, 12];

/** The cord and the crackers still on it (the first `gone` from the bottom have banged). */
function crackers(c: Canvas, gone: number) {
  const left = CRACKER_ROWS.slice(0, CRACKER_ROWS.length - gone);
  c.rect(14, 2, 1, (left.at(-1) ?? 2) - 1, CORD);
  for (const y of left) {
    c.rect(13, y, 3, 1, CRACKER);
    c.set(14, y, GOLD);
  }
}

/** A bang at row `y` beside the cord: a white flash with gold and red sparks. */
function bang(c: Canvas, y: number, big: boolean) {
  c.set(14, y, WHITE);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    c.set(14 + dx, y + dy, GOLD);
  if (big)
    for (const [dx, dy] of [
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ])
      c.set(14 + dx, y + dy, RED);
}

/**
 * Clawd under two swaying red lanterns; the firecrackers beside him are lit at the bottom and bang
 * one after another up the string (he winces at each), the smoke clears, and a new string is hung.
 */
export function chineseNewYearIdle(): Anim {
  const n = CRACKER_ROWS.length;
  const scene = (c: Canvas, i: number, wince = false) => {
    redLantern(c, 3, i, 0);
    redLantern(c, 9, i, 2);
    clawd(c, 0, CLAWD_TOP, wince);
  };
  const steps: [number, (c: Canvas) => void][] = [
    [600, (c) => (scene(c, 0), crackers(c, 0))],
    [250, (c) => (scene(c, 1), crackers(c, 0), c.set(14, 14, GOLD), c.set(14, 13, CORD))],
    [200, (c) => (scene(c, 2), crackers(c, 0), c.set(14, 13, WHITE))],
  ];
  for (let k = 0; k < n; k++) {
    const y = CRACKER_ROWS[n - 1 - k];
    steps.push([170, (c) => (scene(c, 3 + k, true), crackers(c, k + 1), bang(c, y, k % 2 === 0))]);
    steps.push([170, (c) => (scene(c, 3 + k), crackers(c, k + 1), c.set(13, y + 1, SMOKE_GREY), c.set(15, y - 1, SMOKE_GREY))]);
  }
  steps.push([300, (c) => (scene(c, 0), crackers(c, n), c.set(13, 3, SMOKE_GREY), c.set(15, 6, SMOKE_GREY), c.set(14, 9, SMOKE_GREY))]);
  steps.push([500, (c) => (scene(c, 1), crackers(c, n))]);
  return story(steps);
}

/* ---------- Hanukkah ---------- */

const CANDLE_BLUE: Rgb = [0x30, 0x70, 0xff];
const CANDLE_LIGHT: Rgb = [0x90, 0xc0, 0xff];
const MENORAH: Rgb = [0xd0, 0xa0, 0x20];
const DREIDEL: Rgb = [0x40, 0x80, 0xff];
const SILVER: Rgb = [0xc0, 0xc0, 0xd0];
/** The eight candles' columns, a gap between each so they read as candles; the shamash (the helper) stands taller in the middle. */
const CANDLE_X = [0, 2, 4, 6, 9, 11, 13, 15];
const SHAMASH_X = 7; // two columns wide: 7 and 8
/** The order they are lit in: left to right, the newest first. */
const LIGHT_ORDER = CANDLE_X;

/** The menorah on its shelf above Clawd: candles on rows 3-4, the shamash rows 1-4, the holder on row 5. */
function menorah(c: Canvas, lit: number, shamashLit: boolean, i: number) {
  c.rect(0, 5, 16, 1, MENORAH);
  c.rect(SHAMASH_X, 1, 2, 4, WHITE);
  CANDLE_X.forEach((x, k) => c.rect(x, 3, 1, 2, k % 2 ? CANDLE_LIGHT : CANDLE_BLUE));
  const tones: Rgb[] = [GOLD, [0xff, 0x90, 0x10], WHITE];
  const flame = (x: number, y: number, k: number) => c.set(x, y, tones[(i + k) % 3]);
  if (shamashLit) (flame(SHAMASH_X, 0, 0), flame(SHAMASH_X + 1, 0, 1));
  LIGHT_ORDER.slice(0, lit).forEach((x, k) => flame(x, 2, k + 1));
}

/** A dreidel at columns 13-15, rows 11-14, spinning (its faces flash by), or toppled when `down`. */
function dreidel(c: Canvas, i: number) {
  c.set(14, 11, SILVER);
  c.blit(i % 2 ? ['BWB', 'BBB', '.B.'] : ['WBW', 'WWW', '.W.'], 13, 12, { B: DREIDEL, W: SILVER });
}

/**
 * Clawd under a menorah on the shelf: the shamash is lit, then it lights the eight candles one by one,
 * and they all burn together while a dreidel spins beside him.
 */
export function hanukkahIdle(): Anim {
  const scene = (c: Canvas, lit: number, shamash: boolean, i: number, blink = false) => {
    menorah(c, lit, shamash, i);
    clawd(c, 0, CLAWD_TOP, blink);
    dreidel(c, i);
  };
  const steps: [number, (c: Canvas) => void][] = [
    [400, (c) => scene(c, 0, false, 0)],
    [300, (c) => scene(c, 0, true, 1)],
  ];
  for (let n = 1; n <= 8; n++) steps.push([200, (c) => scene(c, n, true, n)]);
  for (let i = 0; i < 8; i++) steps.push([250, (c) => scene(c, 8, true, i, i === 5)]);
  return story(steps);
}

/* ---------- Holi ---------- */

const GULAL: Rgb[] = [
  [0xff, 0x30, 0xa0], // pink
  [0x30, 0xe0, 0x50], // green
  [0xff, 0xd0, 0x20], // yellow
  [0x30, 0x90, 0xff], // blue
  [0xa0, 0x40, 0xff], // purple
];
const dimmed = (c: Rgb): Rgb => [c[0] >> 1, c[1] >> 1, c[2] >> 1];

/** One throw of colour: where it flies (three points), where it lands on Clawd, and the spots it leaves. */
interface Throw {
  col: Rgb;
  path: [number, number][];
  splat: [number, number];
  spots: [number, number][];
}
const THROWS: Throw[] = [
  {
    col: GULAL[0],
    path: [
      [15, 3],
      [13, 5],
      [12, 7],
    ],
    splat: [11, 9],
    spots: [
      [11, 9],
      [12, 10],
      [10, 10],
      [11, 11],
    ],
  },
  {
    col: GULAL[1],
    path: [
      [0, 3],
      [2, 5],
      [3, 7],
    ],
    splat: [4, 9],
    spots: [
      [4, 9],
      [3, 10],
      [5, 10],
      [5, 8],
    ],
  },
  {
    col: GULAL[2],
    path: [
      [8, 0],
      [8, 2],
      [8, 4],
    ],
    splat: [7, 7],
    spots: [
      [6, 7],
      [8, 7],
      [7, 8],
      [9, 7],
    ],
  },
  {
    col: GULAL[3],
    path: [
      [15, 12],
      [14, 11],
      [13, 10],
    ],
    splat: [9, 11],
    spots: [
      [8, 11],
      [9, 12],
      [10, 11],
      [7, 12],
    ],
  },
];

/** Clawd (centred, at x 2, shifted by `dx`) wearing every spot of colour from the first `n` throws. */
function colouredClawd(c: Canvas, n: number, dx = 0, blink = false) {
  clawd(c, 2 + dx, CLAWD_TOP, blink);
  THROWS.slice(0, n).forEach((t) => t.spots.forEach(([x, y]) => c.set(x + dx, y, t.col)));
}

/** A puff of powder bursting at (x, y). */
function puff(c: Canvas, x: number, y: number, col: Rgb, big: boolean) {
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    c.set(x + dx, y + dy, col);
  if (big)
    for (const [dx, dy] of [
      [2, 0],
      [-2, 0],
      [0, -2],
      [1, -1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ])
      c.set(x + dx, y + dy, dimmed(col));
}

/**
 * Holi: clouds of coloured powder fly in from all sides and burst on Clawd, until he is covered in
 * pink, green, yellow and blue; he beams in a haze of colour, then shakes it all off and it begins again.
 */
export function holiIdle(): Anim {
  const steps: [number, (c: Canvas) => void][] = [[400, (c) => colouredClawd(c, 0)]];
  THROWS.forEach((t, k) => {
    for (const [x, y] of t.path) {
      steps.push([150, (c) => (colouredClawd(c, k), c.rect(x, y, 2, 2, t.col))]);
    }
    steps.push([150, (c) => (colouredClawd(c, k + 1, 0, true), puff(c, t.splat[0], t.splat[1], t.col, true))]);
    steps.push([150, (c) => colouredClawd(c, k + 1)]);
  });
  // he beams in a haze of colour
  const haze: [number, number][] = [
    [1, 2],
    [5, 1],
    [10, 3],
    [14, 1],
    [2, 5],
    [13, 6],
    [7, 2],
    [0, 12],
    [15, 13],
  ];
  for (let i = 0; i < 6; i++) {
    steps.push([
      250,
      (c) => {
        haze.forEach(([x, y], k) => c.set(x, (y + i) % 7, dimmed(GULAL[(k + i) % GULAL.length])));
        colouredClawd(c, THROWS.length, 0, i === 3);
      },
    ]);
  }
  // a good shake, and the colour falls off as dust
  for (const [dx, n] of [
    [1, 4],
    [-1, 3],
    [1, 2],
    [-1, 1],
    [0, 0],
  ] as const) {
    steps.push([
      160,
      (c) => {
        colouredClawd(c, n, dx);
        for (let x = 1; x < 15; x += 3) c.set(x + (n % 2), 15, dimmed(GULAL[(x + n) % GULAL.length]));
      },
    ]);
  }
  steps.push([400, (c) => colouredClawd(c, 0)]);
  return story(steps);
}

/* ---------- Birthday ---------- */

const ICING: Rgb = [0xff, 0xf0, 0xf0];
const SPONGE: Rgb = [0xff, 0x70, 0xb0];
const PLATE: Rgb = [0xa0, 0xa0, 0xb0];
const BALLOONS: [number, Rgb][] = [
  [1, [0xff, 0x20, 0x40]],
  [8, [0x30, 0x90, 0xff]],
];
/** The cake at columns 11-15: icing with a drip, pink sponge, a plate; two candles on top. */
const CAKE = ['WWWWW', 'PWPPW', 'PPPPP', 'PPPPP'];

/** Balloons bobbing up and down, strings hanging. */
function balloons(c: Canvas, i: number) {
  BALLOONS.forEach(([x, col], k) => {
    const y = (i + k) % 4 < 2 ? 0 : 1;
    c.rect(x, y, 2, 2, col);
    c.set(x + 1, y + 2, PLATE);
    c.set(x + 1, y + 3, PLATE);
  });
}

/** The cake, its candles lit (flames flickering), blown (leaning, `blown`), or out (smoke rising). */
function cake(c: Canvas, flames: 'lit' | 'blown' | 'out', i: number) {
  c.blit(CAKE, 11, 11, { W: ICING, P: SPONGE });
  c.rect(10, 15, 6, 1, PLATE);
  c.rect(12, 9, 1, 2, [0x40, 0xc0, 0xff]);
  c.rect(14, 9, 1, 2, GOLD);
  for (const x of [12, 14]) {
    if (flames === 'lit') c.set(x, 8, i % 2 ? GOLD : [0xff, 0x90, 0x10]);
    if (flames === 'blown') c.set(x + 1, 8, [0xff, 0x90, 0x10]);
    if (flames === 'out') c.set(x + (i % 2), 8 - (i % 3), PLATE);
  }
}

/**
 * Clawd in a party hat beside a birthday cake, balloons bobbing: he takes a deep breath, blows the
 * candles out, and confetti bursts all over; then the candles are lit again.
 */
export function birthdayIdle(): Anim {
  const confetti: [number, number, Rgb][] = [
    [2, 3, GULAL[0]],
    [6, 1, GULAL[1]],
    [10, 2, GULAL[2]],
    [13, 4, GULAL[3]],
    [4, 6, GULAL[4]],
    [11, 6, GULAL[0]],
    [0, 8, GULAL[2]],
    [15, 1, GULAL[1]],
  ];
  const steps: [number, (c: Canvas) => void][] = [];
  for (let i = 0; i < 4; i++) steps.push([250, (c) => (balloons(c, i), partyClawd(c, 0), cake(c, 'lit', i))]);
  // a deep breath...
  steps.push([450, (c) => (balloons(c, 0), partyClawd(c, 0, CLAWD_BLINK), cake(c, 'lit', 0))]);
  // ...and blow
  steps.push([200, (c) => (balloons(c, 1), partyClawd(c, 0), cake(c, 'blown', 0), c.set(12, 7, WHITE), c.set(13, 6, WHITE))]);
  steps.push([300, (c) => (balloons(c, 1), partyClawd(c, 0), cake(c, 'out', 0))]);
  // hooray: confetti everywhere, drifting down
  for (let f = 0; f < 4; f++) {
    steps.push([
      f === 0 ? 200 : 260,
      (c) => {
        for (const [x, y, col] of confetti) c.set(x + (f % 2), y + f * 2, col);
        balloons(c, 2 + f);
        partyClawd(c, 0, f === 1 ? CLAWD_BLINK : CLAWD);
        cake(c, 'out', f + 1);
      },
    ]);
  }
  steps.push([400, (c) => (balloons(c, 2), partyClawd(c, 0), cake(c, 'out', 3))]);
  return story(steps);
}

/* ---------- the registry ---------- */

const idleTheme = (name: string, label: string, draw: () => Anim, tags: readonly ThemeTag[] = []): Theme => ({
  name,
  label,
  tags,
  sprites: () => ({ idle: draw() }),
});
const CULTURAL: readonly ThemeTag[] = ['cultural'];

/** Every theme, in the order the menu and docs list them. */
export const THEMES: Record<string, Theme> = {
  christmas: idleTheme('christmas', 'Christmas', christmasIdle), // Santa and a tree: not tagged
  newyear: idleTheme('newyear', 'Happy New Year', newYearIdle),
  valentines: idleTheme('valentines', "Valentine's Day", valentinesIdle),
  easter: idleTheme('easter', 'Easter', easterIdle, CULTURAL),
  ramadan: idleTheme('ramadan', 'Ramadan', ramadanIdle, CULTURAL),
  eid: idleTheme('eid', 'Eid', eidIdle, CULTURAL),
  diwali: idleTheme('diwali', 'Diwali', diwaliIdle, CULTURAL),
  chinesenewyear: idleTheme('chinesenewyear', 'Chinese New Year', chineseNewYearIdle, CULTURAL),
  holi: idleTheme('holi', 'Holi', holiIdle, CULTURAL),
  hanukkah: idleTheme('hanukkah', 'Hanukkah', hanukkahIdle, CULTURAL),
  halloween: idleTheme('halloween', 'Halloween', halloweenIdle),
  birthday: idleTheme('birthday', 'Birthday', birthdayIdle), // shows on the day the user sets
};

/** Whether a theme is on by default: everything but the religious and cultural festivals. */
export const onByDefault = (t: Theme) => !t.tags.includes('cultural');

/**
 * The themes to pass over, from the user's explicit choices (theme -> on/off); a theme they have
 * not touched follows its default, so one added in a later release starts the right way.
 */
export function skippedThemes(choices: Readonly<Record<string, boolean>>): string[] {
  return Object.values(THEMES)
    .filter((t) => !(Object.hasOwn(choices, t.name) ? choices[t.name] : onByDefault(t)))
    .map((t) => t.name);
}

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
