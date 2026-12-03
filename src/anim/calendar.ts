/**
 * The theme calendar: which theme is in season on a given day, read off the system clock.
 *
 * Dates that move every year are worked out, not listed: Easter by the Gregorian computus,
 * Ramadan and Eid from the Islamic (Umm al-Qura) calendar built into Node's Intl. So the
 * default calendar below is right for any year without a code change.
 *
 * To change the dates without an update, put a `themes.json` next to settings.json
 * (see `defaultCalendarPath`); the daemon reads it again whenever it changes:
 *
 *   { "calendar": [
 *       { "theme": "christmas", "from": "12-01", "to": "12-26" },     // every year, inclusive
 *       { "theme": "valentines", "on": "02-14" },                     // one day every year
 *       { "theme": "easter", "easter": [-2, 1] },                     // Good Friday to Easter Monday
 *       { "theme": "ramadan", "hijri": { "month": 9 } },              // the whole Islamic month
 *       { "theme": "eid", "hijri": { "month": 10, "from": 1, "to": 3 } },
 *       { "theme": "halloween", "from": "2027-10-30", "to": "2027-10-31" }  // one year only
 *   ] }
 *
 * The first entry that matches wins, so put short events before long ones they overlap.
 * Every date is the local date of the machine the daemon runs on, from midnight to midnight.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

export type CalendarRule = { theme: string } & (
  { from: string; to: string } | { on: string } | { easter: [number, number] } | { hijri: { month: number; from?: number; to?: number } }
);

/** Every year, with no updates. Short events first: the first match wins. */
export const DEFAULT_CALENDAR: CalendarRule[] = [
  { theme: 'newyear', from: '12-31', to: '01-01' },
  { theme: 'christmas', from: '12-01', to: '12-26' },
  { theme: 'valentines', on: '02-14' },
  { theme: 'easter', easter: [-2, 1] }, // Good Friday to Easter Monday
  { theme: 'eid', hijri: { month: 10, from: 1, to: 3 } }, // Eid al-Fitr
  { theme: 'eid', hijri: { month: 12, from: 10, to: 13 } }, // Eid al-Adha
  { theme: 'ramadan', hijri: { month: 9 } },
  { theme: 'halloween', from: '10-25', to: '10-31' },
];

export function defaultCalendarPath(): string {
  const base =
    process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Application Support', 'clawdbox')
      : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'clawdbox');
  return join(base, 'themes.json');
}

const MD = /^(\d{2})-(\d{2})$/;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A day number (days since 1970-01-01) for a calendar date; no time zones involved. */
const dayNo = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
const localDayNo = (t: Date) => dayNo(t.getFullYear(), t.getMonth() + 1, t.getDate());

/** Easter Sunday (Western) of `year`, as [month, day]: the anonymous Gregorian computus. */
export function easterSunday(year: number): [number, number] {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}

let hijriFmt: Intl.DateTimeFormat | null | undefined;
/** The Islamic (Umm al-Qura) date of a local day, or null where Node was built without the calendar. */
export function hijriDate(t: Date): { year: number; month: number; day: number } | null {
  if (hijriFmt === undefined) {
    try {
      hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { year: 'numeric', month: 'numeric', day: 'numeric' });
      if (hijriFmt.resolvedOptions().calendar !== 'islamic-umalqura') hijriFmt = null;
    } catch {
      hijriFmt = null;
    }
  }
  if (!hijriFmt) return null;
  // noon of the local day, so a DST change never lands on the day before
  const noon = new Date(t.getFullYear(), t.getMonth(), t.getDate(), 12);
  const parts = Object.fromEntries(hijriFmt.formatToParts(noon).map((p) => [p.type, p.value]));
  const [year, month, day] = [parts.year, parts.month, parts.day].map((v) => parseInt(v, 10));
  return [year, month, day].every(Number.isFinite) ? { year, month, day } : null;
}

const validMD = (m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

/** Does `rule` cover the local day of `t`? */
export function ruleMatches(rule: CalendarRule, t: Date): boolean {
  const y = t.getFullYear();
  const today = localDayNo(t);
  if ('on' in rule) return ruleMatches({ theme: rule.theme, from: rule.on, to: rule.on }, t);
  if ('from' in rule) {
    const fy = YMD.exec(rule.from);
    const ty = YMD.exec(rule.to);
    if (fy && ty) {
      return dayNo(+fy[1], +fy[2], +fy[3]) <= today && today <= dayNo(+ty[1], +ty[2], +ty[3]);
    }
    const f = MD.exec(rule.from);
    const to = MD.exec(rule.to);
    if (!f || !to) return false;
    const md = (t.getMonth() + 1) * 100 + t.getDate();
    const [a, b] = [+f[1] * 100 + +f[2], +to[1] * 100 + +to[2]];
    return a <= b ? a <= md && md <= b : md >= a || md <= b; // from > to wraps over New Year
  }
  if ('easter' in rule) {
    // this year's Easter, and next year's for a window that reaches back over New Year
    return [y, y + 1].some((ey) => {
      const [m, d] = easterSunday(ey);
      const e = dayNo(ey, m, d);
      return e + rule.easter[0] <= today && today <= e + rule.easter[1];
    });
  }
  if ('hijri' in rule) {
    const h = hijriDate(t);
    if (!h || h.month !== rule.hijri.month) return false;
    return (rule.hijri.from ?? 1) <= h.day && h.day <= (rule.hijri.to ?? 30);
  }
  return false;
}

/** The theme in season on the local day of `t` (the first matching rule), or null. */
export function themeOn(t: Date, rules: readonly CalendarRule[]): string | null {
  return rules.find((r) => ruleMatches(r, t))?.theme ?? null;
}

/** The next day (after today, within `days`) a different theme comes into season. */
export function nextTheme(t: Date, rules: readonly CalendarRule[], days = 400): { theme: string; date: string } | null {
  const now = themeOn(t, rules);
  for (let i = 1; i <= days; i++) {
    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i, 12);
    const th = themeOn(d, rules);
    if (th && th !== now) return { theme: th, date: isoDay(d) };
  }
  return null;
}

export const isoDay = (t: Date) =>
  `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;

/**
 * Check a calendar read from JSON. Entries that are not understood, or name a theme not in
 * `known`, are left out and reported, so one typo never turns the whole calendar off.
 * Accepts `{ "calendar": [...] }` or a bare array.
 */
export function parseCalendar(raw: unknown, known: readonly string[]): { rules: CalendarRule[]; errors: string[] } {
  const list = Array.isArray(raw) ? raw : (raw as { calendar?: unknown } | null)?.calendar;
  if (!Array.isArray(list)) return { rules: [], errors: ['expected {"calendar": [ ... ]}'] };
  const rules: CalendarRule[] = [];
  const errors: string[] = [];
  list.forEach((e: unknown, i) => {
    const bad = (why: string) => errors.push(`entry ${i + 1}: ${why}`);
    if (typeof e !== 'object' || e === null) return bad('not an object');
    const o = e as Record<string, unknown>;
    if (typeof o.theme !== 'string' || !known.includes(o.theme)) {
      return bad(`unknown theme ${JSON.stringify(o.theme)} (known: ${known.join(', ')})`);
    }
    const theme = o.theme;
    const dateOk = (s: unknown): s is string => {
      if (typeof s !== 'string') return false;
      const md = MD.exec(s);
      if (md) return validMD(+md[1], +md[2]);
      const ymd = YMD.exec(s);
      return !!ymd && validMD(+ymd[2], +ymd[3]);
    };
    if ('on' in o) {
      if (!dateOk(o.on)) return bad('"on" must be "MM-DD" or "YYYY-MM-DD"');
      rules.push({ theme, on: o.on });
    } else if ('from' in o || 'to' in o) {
      if (!dateOk(o.from) || !dateOk(o.to)) return bad('"from" and "to" must be "MM-DD" or "YYYY-MM-DD"');
      if (YMD.test(o.from) !== YMD.test(o.to)) return bad('"from" and "to" must both have a year, or neither');
      rules.push({ theme, from: o.from, to: o.to });
    } else if ('easter' in o) {
      const ea = o.easter;
      if (!Array.isArray(ea) || ea.length !== 2 || !ea.every((n) => Number.isInteger(n) && Math.abs(n) <= 120) || ea[0] > ea[1]) {
        return bad('"easter" must be [first, last] days from Easter Sunday, e.g. [-2, 1]');
      }
      rules.push({ theme, easter: [ea[0], ea[1]] });
    } else if ('hijri' in o) {
      const h = o.hijri as Record<string, unknown> | null;
      const day = (v: unknown) => v === undefined || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 30);
      if (!h || typeof h !== 'object' || !Number.isInteger(h.month) || (h.month as number) < 1 || (h.month as number) > 12) {
        return bad('"hijri" needs a month 1-12, e.g. {"month": 9}');
      }
      if (!day(h.from) || !day(h.to)) return bad('"hijri" from/to must be days 1-30');
      rules.push({
        theme,
        hijri: {
          month: h.month as number,
          ...(h.from !== undefined && { from: h.from as number }),
          ...(h.to !== undefined && { to: h.to as number }),
        },
      });
    } else {
      bad('needs one of "on", "from"/"to", "easter" or "hijri"');
    }
  });
  return { rules, errors };
}
