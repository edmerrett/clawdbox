import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CALENDAR, easterSunday, hijriDate, nextTheme, parseCalendar, ruleMatches, themeOn } from '../src/anim/calendar.js';
import { THEMES } from '../src/anim/themes.js';
import { ThemePicker } from '../src/daemon/theme-picker.js';

const day = (s: string) => new Date(`${s}T12:00:00`);
const known = Object.keys(THEMES);

test('Easter Sunday by the computus matches the published dates', () => {
  const known: Record<number, [number, number]> = {
    2000: [4, 23],
    2019: [4, 21],
    2024: [3, 31],
    2025: [4, 20],
    2026: [4, 5],
    2027: [3, 28],
    2028: [4, 16],
    2030: [4, 21],
    2038: [4, 25],
    2285: [3, 22],
  };
  for (const [y, md] of Object.entries(known)) assert.deepEqual(easterSunday(+y), md, `Easter ${y}`);
});

test('the Islamic calendar is available, so Ramadan and Eid need no yearly update', () => {
  assert.deepEqual(hijriDate(day('2026-02-18')), { year: 1447, month: 9, day: 1 });
  assert.deepEqual(hijriDate(day('2027-03-09'))?.month, 10);
  assert.equal(themeOn(day('2030-01-10'), DEFAULT_CALENDAR), 'ramadan', 'Ramadan 1451 is in January 2030');
});

test('date ranges: inclusive, wrap over New Year, one-off years', () => {
  const r = (o: object) => ({ theme: 'christmas', ...o }) as Parameters<typeof ruleMatches>[0];
  assert.ok(ruleMatches(r({ from: '12-30', to: '01-02' }), day('2027-01-02')));
  assert.ok(ruleMatches(r({ from: '12-30', to: '01-02' }), day('2026-12-30')));
  assert.ok(!ruleMatches(r({ from: '12-30', to: '01-02' }), day('2027-01-03')));
  assert.ok(ruleMatches(r({ on: '02-29' }), day('2028-02-29')));
  assert.ok(ruleMatches(r({ from: '2027-06-01', to: '2027-06-03' }), day('2027-06-03')));
  assert.ok(!ruleMatches(r({ from: '2027-06-01', to: '2027-06-03' }), day('2028-06-02')));
  // an Easter window reaching back over New Year (silly, but must not break)
  assert.ok(ruleMatches(r({ easter: [-100, 0] }), day('2026-12-31')), 'Easter 2027 minus 100 days is in Dec 2026');
});

test('nextTheme finds the next change', () => {
  assert.deepEqual(nextTheme(day('2026-11-02'), DEFAULT_CALENDAR), { theme: 'christmas', date: '2026-12-01' });
  assert.deepEqual(nextTheme(day('2026-12-03'), DEFAULT_CALENDAR), { theme: 'newyear', date: '2026-12-31' });
  assert.equal(nextTheme(day('2026-12-03'), []), null);
});

test('parseCalendar keeps good entries and reports bad ones', () => {
  const { rules, errors } = parseCalendar(
    {
      calendar: [
        { theme: 'christmas', from: '12-10', to: '12-25' },
        { theme: 'hogmanay', on: '12-31' },
        { theme: 'valentines', on: '2-14' },
        { theme: 'easter', easter: [1, -1] },
        { theme: 'eid', hijri: { month: 13 } },
        { theme: 'halloween', from: '2027-10-30', to: '10-31' },
        { theme: 'halloween' },
        'nope',
        { theme: 'ramadan', hijri: { month: 9, from: 1, to: 10 } },
        { theme: 'easter', easter: [0, 0] },
      ],
    },
    known,
  );
  assert.deepEqual(rules, [
    { theme: 'christmas', from: '12-10', to: '12-25' },
    { theme: 'ramadan', hijri: { month: 9, from: 1, to: 10 } },
    { theme: 'easter', easter: [0, 0] },
  ]);
  assert.equal(errors.length, 7);
  assert.match(errors[0], /entry 2: unknown theme "hogmanay"/);
  assert.deepEqual(parseCalendar([{ theme: 'eid', on: '04-01' }], known).rules, [{ theme: 'eid', on: '04-01' }], 'a bare array works');
  assert.equal(parseCalendar({ nope: 1 }, known).rules.length, 0);
  assert.deepEqual(parseCalendar(JSON.parse(JSON.stringify({ calendar: DEFAULT_CALENDAR })), known).rules, DEFAULT_CALENDAR);
});

test('ThemePicker: built-in until themes.json appears, follows edits to it, back to built-in when it goes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clawdbox-cal-'));
  const path = join(dir, 'themes.json');
  const logs: string[] = [];
  const p = new ThemePicker(path, (m) => logs.push(m));
  const on = { themes: true, pin: null, skip: [] };
  assert.equal(p.pick(day('2026-12-03'), on)?.name, 'christmas');
  assert.equal(p.pick(day('2026-12-03'), { themes: false, pin: null, skip: [] }), null, 'off is off');
  assert.equal(p.pick(day('2026-07-03'), on), null, 'nothing in season');
  assert.equal(p.pick(day('2026-07-03'), { themes: true, pin: 'halloween', skip: [] })?.name, 'halloween', 'a pin previews any theme');
  assert.equal(p.pick(day('2026-07-03'), { themes: false, pin: 'halloween', skip: [] }), null, 'but not while themes are off');

  writeFileSync(
    path,
    JSON.stringify({
      calendar: [
        { theme: 'halloween', from: '07-01', to: '07-31' },
        { theme: 'nope', on: '01-01' },
      ],
    }),
  );
  assert.equal(p.pick(day('2026-07-03'), on)?.name, 'halloween');
  assert.equal(p.pick(day('2026-12-03'), on), null, 'the file replaces the built-in calendar');
  const info = p.info(day('2026-07-03'), on);
  assert.equal(info.theme, 'halloween');
  assert.equal(info.calendar, path);
  assert.equal(info.calendarErrors?.length, 1);
  assert.ok(logs.some((l) => l.includes('unknown theme "nope"')));

  writeFileSync(path, JSON.stringify({ calendar: [{ theme: 'easter', on: '07-03' }] }));
  utimesSync(path, new Date(), new Date(Date.now() + 5000)); // a new mtime even on coarse filesystems
  assert.equal(p.pick(day('2026-07-03'), on)?.name, 'easter', 'an edit takes effect without a restart');

  writeFileSync(path, '{broken');
  utimesSync(path, new Date(), new Date(Date.now() + 10000));
  assert.equal(p.pick(day('2026-12-03'), on)?.name, 'christmas', 'a broken file falls back to the built-in calendar');

  rmSync(path);
  assert.equal(p.info(day('2026-12-03'), on).calendar, 'built-in');
  rmSync(dir, { recursive: true });
});

test('ThemePicker.info: label and next theme for the menu bar', () => {
  const p = new ThemePicker(join(tmpdir(), 'clawdbox-no-such-dir', 'themes.json'));
  const { list, ...dec } = p.info(day('2026-12-03'), { themes: false, pin: null, skip: [] });
  assert.equal(list.length, Object.keys(THEMES).length);
  assert.deepEqual(
    list[0],
    { name: 'christmas', label: 'Christmas', on: true, from: '2026-12-03', to: '2026-12-26' },
    'a current run starts today',
  );
  assert.deepEqual(
    list.find((t) => t.name === 'easter'),
    { name: 'easter', label: 'Easter', on: true, from: '2027-03-26', to: '2027-03-29' },
  );
  assert.deepEqual(dec, {
    enabled: false,
    theme: null,
    label: 'Christmas',
    pinned: null,
    next: { theme: 'newyear', label: 'Happy New Year', from: '2026-12-31' },
    calendar: 'built-in',
  });
  const july = p.info(day('2026-07-03'), { themes: true, pin: null, skip: [] });
  assert.equal(july.theme, null);
  assert.equal(july.label, 'Halloween', 'out of season the label names what comes next');
  assert.deepEqual(
    p.year(2026).map((s) => `${s.theme} ${s.from} ${s.to}`),
    [
      'newyear 2026-01-01 2026-01-01',
      'valentines 2026-02-14 2026-02-14',
      'ramadan 2026-02-18 2026-03-19',
      'eid 2026-03-20 2026-03-22',
      'easter 2026-04-03 2026-04-06',
      'eid 2026-05-27 2026-05-30',
      'halloween 2026-10-25 2026-10-31',
      'christmas 2026-12-01 2026-12-26',
      'newyear 2026-12-31 2026-12-31',
    ],
  );
});

test('skipped themes are passed over: an overlapping theme shows instead, and a pin still previews', () => {
  const p = new ThemePicker(join(tmpdir(), 'clawdbox-no-such-dir', 'themes.json'));
  const c = (skip: string[], pin: string | null = null) => ({ themes: true, pin, skip });
  assert.equal(p.pick(day('2027-02-14'), c([]))?.name, 'valentines');
  assert.equal(p.pick(day('2027-02-14'), c(['valentines']))?.name, 'ramadan', "Ramadan takes Valentine's Day when it is skipped");
  assert.equal(p.pick(day('2027-02-14'), c(['valentines', 'ramadan'])), null);
  assert.equal(p.pick(day('2026-04-04'), c(['easter'])), null);
  assert.equal(p.pick(day('2026-04-04'), c(['easter'], 'easter'))?.name, 'easter', 'a pin previews even a skipped theme');
  const info = p.info(day('2026-12-03'), c(['christmas', 'newyear']));
  assert.equal(info.theme, null);
  assert.deepEqual(info.next, { theme: 'ramadan', label: 'Ramadan', from: '2027-02-08' }, 'next skips what you do not want');
  assert.deepEqual(
    info.list.filter((t) => !t.on).map((t) => t.name),
    ['christmas', 'newyear'],
  );
  assert.ok(!p.year(2026, ['ramadan', 'eid']).some((s) => s.theme === 'ramadan' || s.theme === 'eid'));
});
