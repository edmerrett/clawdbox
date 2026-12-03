import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lunarNewYear, diwali, holi, newMoonAfter, fullMoonAfter, fromJd, toJd } from '../src/anim/astro.js';
import {
  kislev25,
  DEFAULT_CALENDAR,
  easterSunday,
  hijriDate,
  nextTheme,
  parseCalendar,
  ruleMatches,
  themeOn,
} from '../src/anim/calendar.js';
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
  assert.deepEqual(nextTheme(day('2026-11-02'), DEFAULT_CALENDAR), { theme: 'diwali', date: '2026-11-06' });
  assert.deepEqual(nextTheme(day('2026-11-12'), DEFAULT_CALENDAR), { theme: 'christmas', date: '2026-12-01' });
  assert.deepEqual(nextTheme(day('2026-12-03'), DEFAULT_CALENDAR), { theme: 'hanukkah', date: '2026-12-04' });
  assert.deepEqual(nextTheme(day('2026-12-14'), DEFAULT_CALENDAR), { theme: 'newyear', date: '2026-12-31' });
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
    { name: 'christmas', label: 'Christmas', on: true, tags: [], from: '2026-12-03', to: '2026-12-26' },
    'a current run starts today',
  );
  assert.deepEqual(
    list.find((t) => t.name === 'easter'),
    { name: 'easter', label: 'Easter', on: true, tags: ['cultural'], from: '2027-03-26', to: '2027-03-29' },
  );
  assert.deepEqual(dec, {
    enabled: false,
    theme: null,
    label: 'Christmas',
    pinned: null,
    next: { theme: 'hanukkah', label: 'Hanukkah', from: '2026-12-04' },
    birthday: null,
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
      'chinesenewyear 2026-02-16 2026-02-23',
      'ramadan 2026-02-24 2026-03-01',
      'holi 2026-03-02 2026-03-04',
      'ramadan 2026-03-05 2026-03-19',
      'eid 2026-03-20 2026-03-22',
      'easter 2026-04-03 2026-04-06',
      'eid 2026-05-27 2026-05-30',
      'halloween 2026-10-25 2026-10-31',
      'diwali 2026-11-06 2026-11-10',
      'christmas 2026-12-01 2026-12-03',
      'hanukkah 2026-12-04 2026-12-12',
      'christmas 2026-12-13 2026-12-26',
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
  const info = p.info(day('2026-12-03'), c(['christmas', 'newyear', 'hanukkah']));
  assert.equal(info.theme, null);
  assert.deepEqual(
    info.next,
    { theme: 'chinesenewyear', label: 'Chinese New Year', from: '2027-02-05' },
    'next skips what you do not want',
  );
  assert.deepEqual(
    info.list.filter((t) => !t.on).map((t) => t.name),
    ['christmas', 'newyear', 'hanukkah'],
  );
  assert.ok(!p.year(2026, ['ramadan', 'eid']).some((s) => s.theme === 'ramadan' || s.theme === 'eid'));
});

test('Chinese New Year from the moon and the Sun matches the published dates, leap-month winters included', () => {
  const published: Record<number, string> = {
    2000: '2-5',
    2006: '1-29',
    2015: '2-19',
    2020: '1-25',
    2021: '2-12',
    2022: '2-1',
    2023: '1-22',
    2024: '2-10',
    2025: '1-29',
    2026: '2-17',
    2027: '2-6',
    2028: '1-26',
    2029: '2-13',
    2030: '2-3',
    2031: '1-23',
    2032: '2-11',
    2033: '1-31',
    2034: '2-19',
    2035: '2-8',
    2036: '1-28',
    2037: '2-15',
    2038: '2-4',
    2039: '1-24',
    2040: '2-12',
  };
  for (const [y, md] of Object.entries(published)) assert.equal(lunarNewYear(+y).join('-'), md, `Chinese New Year ${y}`);
  // always between 21 January and 20 February
  for (let y = 2000; y <= 2100; y++) {
    const [m, d] = lunarNewYear(y);
    assert.ok((m === 1 && d >= 21) || (m === 2 && d <= 20), `${y}: ${m}-${d}`);
  }
});

test('Diwali from the new moon matches the published dates', () => {
  const published: Record<number, string> = {
    2020: '11-14',
    2021: '11-4',
    2022: '10-24',
    2023: '11-12',
    2024: '11-1',
    2025: '10-20',
    2026: '11-8',
    2027: '10-29',
    2028: '10-17',
    2029: '11-5',
    2030: '10-26',
  };
  for (const [y, md] of Object.entries(published)) assert.equal(diwali(+y).join('-'), md, `Diwali ${y}`);
});

test('new moons are right to the minute', () => {
  // published times (UT): 6 Feb 2027 15:56, 2 Feb 2030 16:07, 21 Oct 2025 12:25
  for (const [from, at] of [
    ['2027-02-01', '2027-02-06T15:56'],
    ['2030-01-28', '2030-02-02T16:07'],
    ['2025-10-15', '2025-10-21T12:25'],
  ]) {
    const nm = fromJd(newMoonAfter(toJd(new Date(from)))).getTime();
    assert.ok(Math.abs(nm - Date.parse(`${at}:00Z`)) < 2 * 60_000, `${at}: got ${new Date(nm).toISOString()}`);
  }
});

test('Holi: the full moon of Phalguna, and the theme always covers the published day of colours', () => {
  const published: Record<number, string> = {
    2020: '03-10',
    2021: '03-29',
    2022: '03-18',
    2023: '03-08',
    2024: '03-25',
    2025: '03-14',
    2026: '03-04',
    2027: '03-22',
    2028: '03-11',
    2029: '03-01',
    2030: '03-20',
  };
  for (const [y, md] of Object.entries(published)) {
    // 2026: a lunar eclipse on the full moon moved Holi a day; the span (bonfire to the day after) still covers it
    assert.equal(
      themeOn(
        day(`${y}-${md}`),
        DEFAULT_CALENDAR.filter((r) => r.theme === 'holi'),
      ),
      'holi',
      `Holi ${y}`,
    );
    if (+y !== 2026)
      assert.equal(
        holi(+y)
          .map((n) => String(n).padStart(2, '0'))
          .join('-'),
        md,
        `Holi ${y} exactly`,
      );
  }
  // full moons to the minute: 3 Mar 2026 11:38, 25 Mar 2024 07:00 (UT)
  for (const [from, at] of [
    ['2026-02-25', '2026-03-03T11:38'],
    ['2024-03-15', '2024-03-25T07:00'],
  ]) {
    const fm = fromJd(fullMoonAfter(toJd(new Date(from)))).getTime();
    assert.ok(Math.abs(fm - Date.parse(`${at}:00Z`)) < 2 * 60_000, `full moon ${at}`);
  }
});

test('Hanukkah: 25 Kislev from the Hebrew calendar, eight nights from the eve', () => {
  const published: Record<number, string> = { 2023: '12-8', 2024: '12-26', 2025: '12-15', 2026: '12-5', 2027: '12-25', 2028: '12-13' };
  for (const [y, md] of Object.entries(published)) assert.equal(kislev25(+y)?.join('-'), md, `25 Kislev ${y}`);
  const h = DEFAULT_CALENDAR.filter((r) => r.theme === 'hanukkah');
  assert.equal(themeOn(day('2026-12-03'), h), null);
  assert.equal(themeOn(day('2026-12-04'), h), 'hanukkah', 'the first candle is lit on the eve');
  assert.equal(themeOn(day('2026-12-12'), h), 'hanukkah', 'the eighth day');
  assert.equal(themeOn(day('2026-12-13'), h), null);
  assert.equal(themeOn(day('2028-01-01'), h), 'hanukkah', 'Hanukkah 2027 runs into the New Year');
});

test('birthday: shows on the day set (beating any festival), nowhere without a date', () => {
  const p = new ThemePicker(join(tmpdir(), 'clawdbox-no-such-dir', 'themes.json'));
  const c = (birthday: string | null, skip: string[] = []) => ({ themes: true, pin: null, skip, birthday });
  assert.equal(p.pick(day('2026-12-25'), c('12-25'))?.name, 'birthday', 'a Christmas birthday is still a birthday');
  assert.equal(p.pick(day('2026-12-25'), c(null))?.name, 'christmas');
  assert.equal(p.pick(day('2026-12-26'), c('12-25'))?.name, 'christmas', 'one day only');
  assert.equal(p.pick(day('2026-12-25'), c('12-25', ['birthday']))?.name, 'christmas', 'and it can be unticked');
  const info = p.info(day('2026-12-03'), c('05-14'));
  assert.equal(info.birthday, '05-14');
  assert.deepEqual(
    info.list.find((t) => t.name === 'birthday'),
    { name: 'birthday', label: 'Birthday', on: true, tags: [], from: '2027-05-14', to: '2027-05-14' },
  );
  assert.equal(p.info(day('2026-12-03'), c(null)).list.find((t) => t.name === 'birthday')?.from, undefined, 'no date, no dates');
  assert.ok(p.year(2027, [], '05-14').some((s) => s.theme === 'birthday' && s.from === '2027-05-14'));
});

test('review fixes: a 29 February birthday every year; backwards ranges are reported; no theme falls back to a plain label', () => {
  const p = new ThemePicker(join(tmpdir(), 'clawdbox-no-such-dir', 'themes.json'));
  const c = (birthday: string | null, skip: string[] = []) => ({ themes: true, pin: null, skip, birthday });
  const others = Object.keys(THEMES).filter((n) => n !== 'birthday'); // (Eid al-Fitr 2028 is 26-28 Feb)
  assert.equal(p.pick(day('2027-02-28'), c('02-29', others))?.name, 'birthday', 'kept on the 28th in other years');
  assert.equal(p.pick(day('2028-02-28'), c('02-29', others))?.name ?? null, null, 'but not in a leap year');
  assert.equal(p.pick(day('2028-02-29'), c('02-29', others))?.name, 'birthday');
  assert.equal(p.info(day('2026-12-03'), c('02-29')).list.find((t) => t.name === 'birthday')?.from, '2027-02-28');
  const { rules, errors } = parseCalendar(
    {
      calendar: [
        { theme: 'eid', hijri: { month: 10, from: 3, to: 1 } },
        { theme: 'halloween', from: '2027-10-31', to: '2027-10-01' },
        { theme: 'halloween', from: '10-31', to: '10-01' },
      ],
    },
    known,
  );
  assert.equal(errors.length, 2, errors.join('; '));
  assert.deepEqual(rules, [{ theme: 'halloween', from: '10-31', to: '10-01' }], 'an every-year range may wrap over New Year');
  const all = Object.keys(THEMES);
  assert.equal(p.info(day('2026-07-03'), c(null, all)).label, 'Seasonal', 'not a theme that will never show');
});
