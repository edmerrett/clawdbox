import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clawdSprites } from '../src/anim/clawd.js';
import {
  THEMES,
  activeTheme,
  chineseNewYearIdle,
  christmasIdle,
  easterIdle,
  newYearIdle,
  onByDefault,
  skippedThemes,
  valentinesIdle,
  withTheme,
} from '../src/anim/themes.js';
import { PIXELS, STATES, fromAnimFile, loopMs, toAnimFile } from '../src/anim/types.js';
import { animationBytes } from '../src/protocol/divoom.js';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/daemon/settings.js';
import { Scheduler } from '../src/daemon/scheduler.js';

const eq = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
/** The lowest row with Clawd-orange in it. */
const feetRow = (px: readonly (readonly number[])[]) =>
  Math.max(...px.flatMap((p, i) => (eq(p, [0xd9, 0x6f, 0x4f]) ? [Math.floor(i / 16)] : [])));

test('the Christmas idle follows the LED rules: 16x16, animates, no strobing, a sane loop, streams quickly', () => {
  const a = christmasIdle();
  assert.equal(a.name, 'idle');
  assert.ok(a.frames.length >= 2);
  for (const f of a.frames) {
    assert.equal(f.pixels.length, PIXELS);
    assert.ok(f.ms >= 150, `a ${f.ms}ms frame strobes on LEDs`);
  }
  const loop = loopMs(a);
  assert.ok(loop >= 400 && loop <= 3000, `loop ${loop}ms`);
  assert.ok(animationBytes(a) < 5000, `${animationBytes(a)} bytes`);
  assert.deepEqual(fromAnimFile(toAnimFile(a)).frames[3].pixels, a.frames[3].pixels, 'survives the JSON round-trip');
});

test('the Christmas idle has a tree, a star, Clawd in a Santa hat, and twinkles', () => {
  const [f0, f2] = [christmasIdle().frames[0], christmasIdle().frames[2]];
  const at = (f: typeof f0, x: number, y: number) => f.pixels[x + 16 * y];
  const count = (f: typeof f0, c: readonly number[]) => f.pixels.filter((p) => eq(p, c)).length;
  assert.ok(count(f0, [0x10, 0x90, 0x30]) >= 20, 'a pine tree');
  assert.deepEqual(at(f0, 12, 0), [0xff, 0xd0, 0x10], 'a star on top');
  assert.ok(count(f0, [0xd9, 0x6f, 0x4f]) >= 40, 'Clawd is there, in his usual orange');
  assert.ok(count(f0, [0xe0, 0x20, 0x20]) >= 10, 'a red Santa hat');
  assert.ok(
    f0.pixels.slice(0, 16 * 7).some((p, i) => i % 16 < 10 && eq(p, [0xc8, 0xd8, 0xf0])),
    'snow in the sky',
  );
  assert.notDeepEqual(at(f0, 11, 4), at(f2, 11, 4), 'the fairy lights change colour');
  // feet on the same row as every standard pose, so switching to and from it never jumps
  const feet = (f: typeof f0) => Math.max(...f.pixels.flatMap((p, i) => (eq(p, [0xd9, 0x6f, 0x4f]) ? [Math.floor(i / 16)] : [])));
  assert.equal(feet(f0), feet(clawdSprites().idle.frames[0]));
});

test('New Year: Clawd trots on, lights a rocket, vanishes as it bursts, and a big HNY shimmers', () => {
  const frames = newYearIdle().frames;
  const lit = (f: (typeof frames)[0], x: number, y: number) => f.pixels[x + 16 * y].some((v) => v > 0);
  const orange = (f: (typeof frames)[0]) => f.pixels.filter((p) => eq(p, [0xd9, 0x6f, 0x4f])).length;
  const leftmost = (f: (typeof frames)[0]) => Math.min(...f.pixels.flatMap((p, i) => (eq(p, [0xd9, 0x6f, 0x4f]) ? [i % 16] : [])));
  // he trots on from the left
  assert.ok(orange(frames[0]) < 20, 'only the front of him at first');
  const whole = frames.findIndex((f) => orange(f) >= 40 && leftmost(f) === 0);
  assert.ok(whole > 2, `then all of him (frame ${whole})`);
  for (let i = 1; i <= whole; i++) assert.notDeepEqual(frames[i].pixels, frames[i - 1].pixels, `step ${i} moves`);
  // the match and the rocket
  assert.ok(lit(frames[0], 14, 11), 'a rocket on its stand');
  const match = frames.findIndex((f) => eq(f.pixels[12 + 16 * 9], [0xff, 0xa0, 0x10]) || eq(f.pixels[12 + 16 * 9], [0xff, 0xe0, 0x40]));
  assert.ok(match >= whole, `he strikes the match once he is there (frame ${match})`);
  const launched = frames.findIndex((f, i) => i > match && !lit(f, 14, 11));
  assert.ok(launched > match, 'the rocket leaves the stand after it is lit');
  // H's crossbar, N's diagonal, Y's stem, full height
  const hny: [number, number][] = [
    [2, 7],
    [7, 7],
    [13, 10],
    [0, 4],
    [15, 4],
  ];
  const at = frames.findIndex((f) => hny.every(([x, y]) => lit(f, x, y)));
  assert.ok(at > launched, `HNY appears after the burst (frame ${at})`);
  for (const f of frames.slice(at)) assert.equal(orange(f), 0, 'Clawd has vanished while HNY shows');
  assert.ok(frames.slice(at).length >= 8, 'HNY stays up a good while');
  assert.notDeepEqual(frames[at + 2].pixels, frames[at + 3].pixels, 'HNY shimmers');
});

test("the stories: Valentine's heart grows and bursts, Easter's chick hatches, the firecrackers go off", () => {
  const count = (f: { pixels: readonly (readonly number[])[] }, col: readonly number[]) => f.pixels.filter((p) => eq(p, col)).length;
  const RED = [0xff, 0x20, 0x40];
  const reds = valentinesIdle().frames.map((f) => count(f, RED));
  const biggest = reds.indexOf(Math.max(...reds));
  assert.ok(reds[0] === 0 && Math.max(...reds) >= 40, 'no heart at first, then a big one');
  assert.ok(
    reds.slice(biggest).some((n) => n > 0 && n < 20),
    'it bursts into small ones',
  );
  assert.equal(reds.at(-1), 0, 'and they float away');

  const CHICK = [0xff, 0xe0, 0x30];
  const chicks = easterIdle().frames.map((f) => count(f, CHICK));
  const hatch = chicks.findIndex((n) => n > 0);
  assert.ok(hatch > 4, `the egg rocks a while before it hatches (frame ${hatch})`);
  assert.ok(
    chicks.slice(hatch).every((n) => n >= 6),
    'and the chick stays out',
  );

  const CRACKER = [0xe0, 0x10, 0x10];
  // only the firecrackers' columns: the lanterns share their red
  const left = chineseNewYearIdle().frames.map((f) => f.pixels.filter((p, i) => i % 16 >= 13 && eq(p, CRACKER)).length);
  assert.ok(left[0] >= 10, 'a full string of firecrackers');
  for (let i = 1; i < left.length; i++) assert.ok(left[i] <= left[i - 1], 'they only ever go off, one after another');
  assert.equal(left.at(-1), 0, 'until none are left');
});

test('religious and cultural festivals are tagged and start off; the rest start on; choices override either way', () => {
  const cultural = Object.values(THEMES)
    .filter((t) => t.tags.includes('cultural'))
    .map((t) => t.name);
  assert.deepEqual(
    cultural.sort(),
    ['chinesenewyear', 'diwali', 'easter', 'eid', 'hanukkah', 'holi', 'ramadan'],
    'Christmas is Santa: not tagged',
  );
  assert.deepEqual(skippedThemes({}).sort(), cultural, 'untouched: only the tagged ones are off');
  assert.deepEqual(
    skippedThemes({ diwali: true, halloween: false }).sort(),
    [...cultural.filter((n) => n !== 'diwali'), 'halloween'].sort(),
  );
  assert.deepEqual(skippedThemes({ nosuchtheme: true }).sort(), cultural, 'unknown names are ignored');
  for (const t of Object.values(THEMES)) assert.equal(onByDefault(t), !cultural.includes(t.name));
});

test('withTheme overrides only what the theme draws and leaves the base set alone', () => {
  const base = clawdSprites();
  const themed = withTheme(base, THEMES.christmas);
  assert.notEqual(themed, base);
  assert.notDeepEqual(themed.idle, base.idle);
  assert.equal(themed.idle.name, 'idle');
  for (const s of STATES) if (s !== 'idle') assert.equal(themed[s], base[s], `${s} is untouched`);
  assert.equal(withTheme(base, null), base, 'themes off is the base set itself');
  assert.equal(clawdSprites().idle.frames.length, base.idle.frames.length);
});

test('every theme follows the LED rules, keeps Clawd and his feet where they always are, and animates', () => {
  const standardFeet = feetRow(clawdSprites().idle.frames[0].pixels);
  for (const t of Object.values(THEMES)) {
    assert.ok(t.label.length > 0);
    for (const [s, a] of Object.entries(t.sprites())) {
      assert.ok((STATES as readonly string[]).includes(s), `${t.name} draws unknown state ${s}`);
      assert.ok(a!.frames.length >= 2, `${t.name} animates`);
      for (const f of a!.frames) {
        assert.equal(f.pixels.length, PIXELS);
        assert.ok(f.ms >= 150, `${t.name}: a ${f.ms}ms frame strobes on LEDs`);
      }
      const ms = loopMs(a!);
      // a story may run longer than a plain loop; a state change never waits more than 1.5 s for it to end
      assert.ok(ms >= 400 && ms <= 8000, `${t.name} loop ${ms}ms`);
      assert.ok(animationBytes(a!) < 5000, `${t.name}: ${animationBytes(a!)} bytes`);
      assert.ok(new Set(a!.frames.map((f) => JSON.stringify(f.pixels))).size >= 2, `${t.name} changes between frames`);
      const f0 = a!.frames[0].pixels;
      if (f0.filter((p) => eq(p, [0xd9, 0x6f, 0x4f])).length >= 40) {
        assert.equal(feetRow(f0), standardFeet, `${t.name}: a loop that opens on Clawd opens with him standing`);
      }
      // Clawd is there, in his usual orange, and wherever he stands his feet are on the standard row
      const withClawd = a!.frames.filter((f) => f.pixels.filter((p) => eq(p, [0xd9, 0x6f, 0x4f])).length >= 40);
      assert.ok(withClawd.length > 0, `${t.name}: Clawd is in it`);
      assert.ok(
        withClawd.some((f) => feetRow(f.pixels) === standardFeet),
        `${t.name}: feet on the standard row, so switching never jumps`,
      );
    }
  }
  assert.deepEqual(Object.keys(THEMES).sort(), [
    'birthday',
    'chinesenewyear',
    'christmas',
    'diwali',
    'easter',
    'eid',
    'halloween',
    'hanukkah',
    'holi',
    'newyear',
    'ramadan',
    'valentines',
  ]);
});

test('the active theme follows the date; out of season there is none', () => {
  const on = (d: string) => activeTheme(new Date(`${d}T12:00:00`))?.name ?? null;
  assert.equal(on('2026-11-30'), null);
  assert.equal(on('2026-12-01'), 'christmas');
  assert.equal(on('2026-12-26'), 'christmas');
  assert.equal(on('2026-12-27'), null);
  assert.equal(on('2026-12-31'), 'newyear');
  assert.equal(on('2027-01-01'), 'newyear');
  assert.equal(on('2027-01-02'), null);
  assert.equal(on('2027-02-14'), 'valentines', "Valentine's wins over Ramadan 2027, which it falls in");
  assert.equal(on('2027-02-15'), 'ramadan');
  assert.equal(on('2026-07-01'), null);
  assert.equal(on('2026-10-24'), null);
  assert.equal(on('2026-10-25'), 'halloween');
  assert.equal(on('2026-10-31'), 'halloween');
  assert.equal(on('2026-11-01'), null);
  // Easter 2026 is 5 April: Good Friday to Easter Monday
  assert.equal(on('2026-04-02'), null);
  assert.equal(on('2026-04-03'), 'easter');
  assert.equal(on('2026-04-06'), 'easter');
  assert.equal(on('2026-04-07'), null);
  // Ramadan 1447 (Umm al-Qura): 18 Feb - 19 Mar 2026; Eid al-Fitr 20-22 Mar; Eid al-Adha 27-30 May
  assert.equal(on('2026-02-15'), null);
  assert.equal(on('2026-02-16'), 'chinesenewyear', "Chinese New Year's Eve (New Year is 17 Feb 2026)");
  assert.equal(on('2026-02-23'), 'chinesenewyear', 'and its first week, which overlaps the start of Ramadan');
  assert.equal(on('2026-02-24'), 'ramadan');
  assert.equal(on('2026-03-19'), 'ramadan');
  // Diwali 2026 is 8 November: Dhanteras (6th) to Bhai Dooj (10th)
  assert.equal(on('2026-11-05'), null);
  assert.equal(on('2026-11-06'), 'diwali');
  assert.equal(on('2026-11-10'), 'diwali');
  assert.equal(on('2026-11-11'), null);
  assert.equal(on('2026-03-20'), 'eid');
  assert.equal(on('2026-03-22'), 'eid');
  assert.equal(on('2026-03-23'), null);
  assert.equal(on('2026-05-27'), 'eid');
  // the change happens at local midnight
  assert.equal(activeTheme(new Date(2026, 11, 30, 23, 59, 59))?.name ?? null, null);
  assert.equal(activeTheme(new Date(2026, 11, 31, 0, 0, 0))?.name, 'newyear');
  assert.equal(activeTheme(new Date(2027, 0, 1, 23, 59, 59))?.name, 'newyear', 'New Year lasts to the end of 1 Jan');
});

test('settings: default off, saved privately, read back; junk falls back to the default', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clawdbox-settings-'));
  const path = join(dir, 'nested', 'settings.json');
  assert.deepEqual(loadSettings(path), DEFAULT_SETTINGS);
  assert.equal(DEFAULT_SETTINGS.themes, false);
  saveSettings(path, { themes: true, pin: 'easter', choices: { ramadan: true, halloween: false }, birthday: '02-29' });
  assert.deepEqual(loadSettings(path), { themes: true, pin: 'easter', choices: { ramadan: true, halloween: false }, birthday: '02-29' });
  if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600);
  writeFileSync(path, '{not json');
  assert.deepEqual(loadSettings(path), DEFAULT_SETTINGS);
  writeFileSync(path, '{"themes":"yes"}');
  assert.deepEqual(loadSettings(path), DEFAULT_SETTINGS);
  writeFileSync(path, '[true]');
  assert.deepEqual(loadSettings(path), DEFAULT_SETTINGS);
  writeFileSync(path, '{"themes":true,"pin":"../x","choices":{}}');
  assert.deepEqual(loadSettings(path), { themes: true, pin: null, choices: {}, birthday: null });
  writeFileSync(path, '{"themes":true,"choices":{"easter":true,"eid":"yes","../x":true,"halloween":false}}');
  assert.deepEqual(
    loadSettings(path),
    { themes: true, pin: null, choices: { easter: true, halloween: false }, birthday: null },
    'junk dropped',
  );
  writeFileSync(path, '{"themes":true}');
  assert.deepEqual(loadSettings(path), { themes: true, pin: null, choices: {}, birthday: null }, 'Christmas is on by default anyway');
  writeFileSync(path, '{"themes":true,"choices":{},"birthday":"02-30"}');
  assert.equal(loadSettings(path).birthday, null, 'not a real day');
  writeFileSync(path, '{"themes":true,"choices":{},"birthday":"02-29"}');
  assert.equal(loadSettings(path).birthday, '02-29', 'a leap-day birthday is a real day');
  writeFileSync(path, '{"themes":false}');
  assert.deepEqual(loadSettings(path), { themes: false, pin: null, choices: {}, birthday: null });
});

test('the scheduler finds loop boundaries in a swapped set without touching its options', () => {
  const loops = Object.fromEntries(STATES.map((s) => [s, 800])) as Record<(typeof STATES)[number], number>;
  const opts = { minHoldMs: 2000, maxBoundaryWaitMs: 1500, loopMs: loops, flashMs: 3500, idleStageAfterMs: 0, idleStageCycleMs: 1 };
  const s = new Scheduler(opts);
  s.shown('idle', 0);
  s.setTarget('reading', 0);
  s.setLoopMs({ ...loops, idle: loopMs(christmasIdle()) }); // 2000 ms
  assert.equal(s.tick(2400), null, '2400 ms is a boundary of the old 800 ms loop, not the new one');
  assert.equal(s.tick(4000), 'reading', 'the new loop ends at 4000 ms');
  assert.equal(opts.loopMs, loops);
  assert.equal(loops.idle, 800);
});
