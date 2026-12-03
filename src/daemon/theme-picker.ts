/**
 * Picks the theme for the panel from the system clock and the theme calendar.
 *
 * The calendar is the built-in one (src/anim/calendar.ts) unless the user keeps a
 * themes.json beside settings.json; that file is read again whenever it changes, so new
 * dates take effect within a minute, with no update and no restart.
 */
import { readFileSync, statSync } from 'node:fs';
import { CalendarRule, DEFAULT_CALENDAR, isoDay, nextTheme, parseCalendar } from '../anim/calendar.js';
import { THEMES, Theme, activeTheme } from '../anim/themes.js';

export interface ThemeChoice {
  /** Themes are switched on (menu bar, `clawdbox themes on`). */
  themes: boolean;
  /** A theme shown whatever the date (to preview one), or null to follow the calendar. */
  pin: string | null;
}

export interface ThemesInfo {
  enabled: boolean;
  /** The theme on the panel now, or null (themes off, or none in season). */
  theme: string | null;
  /** The theme on the panel, or else the next one in season: what Enable Themes shows. */
  label: string;
  /** Set while a theme is pinned for preview. */
  pinned: string | null;
  /** The next theme in the calendar and the day it starts. */
  next: { theme: string; label: string; from: string } | null;
  /** Where the calendar came from: "built-in", or the path of the user's themes.json. */
  calendar: string;
  /** Problems with the user's themes.json (those entries are skipped). */
  calendarErrors?: string[];
}

export class ThemePicker {
  private rules: CalendarRule[] = DEFAULT_CALENDAR;
  private source = 'built-in';
  private errors: string[] = [];
  /** mtime of the file last read ('' none), so an unchanged file is not parsed again. */
  private seen: string | null = null;

  constructor(
    private readonly path: string,
    private readonly log: (m: string) => void = () => {},
  ) {}

  /** The calendar in force, re-reading the user's file if it appeared, changed or went away. */
  calendar(): readonly CalendarRule[] {
    let stamp = '';
    try {
      const st = statSync(this.path);
      stamp = `${st.mtimeMs}:${st.size}`;
    } catch {
      stamp = '';
    }
    if (stamp === this.seen) return this.rules;
    this.seen = stamp;
    if (!stamp) {
      if (this.source !== 'built-in') this.log(`${this.path} is gone; using the built-in theme calendar`);
      [this.rules, this.source, this.errors] = [DEFAULT_CALENDAR, 'built-in', []];
      return this.rules;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(this.path, 'utf8'));
    } catch (e) {
      this.log(`could not read ${this.path} (${(e as Error).message}); using the built-in theme calendar`);
      [this.rules, this.source, this.errors] = [DEFAULT_CALENDAR, 'built-in', [`unreadable: ${(e as Error).message}`]];
      return this.rules;
    }
    const { rules, errors } = parseCalendar(raw, Object.keys(THEMES));
    for (const e of errors) this.log(`${this.path}: ${e} (skipped)`);
    [this.rules, this.source, this.errors] = [rules, this.path, errors];
    this.log(`theme calendar: ${rules.length} entries from ${this.path}`);
    return this.rules;
  }

  /** The theme to lay over the standard sprites at `now`, or null for none. */
  pick(now: Date, c: ThemeChoice): Theme | null {
    if (!c.themes) return null;
    if (c.pin && THEMES[c.pin]) return THEMES[c.pin];
    return activeTheme(now, this.calendar());
  }

  info(now: Date, c: ThemeChoice): ThemesInfo {
    const theme = this.pick(now, c);
    const n = nextTheme(now, this.calendar());
    const next = n ? { theme: n.theme, label: THEMES[n.theme].label, from: n.date } : null;
    const inSeason = activeTheme(now, this.calendar());
    return {
      enabled: c.themes,
      theme: theme?.name ?? null,
      label: (theme ?? inSeason)?.label ?? next?.label ?? THEMES.christmas.label,
      pinned: c.themes && c.pin && THEMES[c.pin] ? c.pin : null,
      next,
      calendar: this.source,
      ...(this.errors.length && { calendarErrors: this.errors }),
    };
  }

  /** The calendar for one year, day by day collapsed into spans: for `clawdbox themes calendar`. */
  year(year: number): { theme: string; label: string; from: string; to: string }[] {
    const rules = this.calendar();
    const out: { theme: string; label: string; from: string; to: string }[] = [];
    for (let d = new Date(year, 0, 1, 12); d.getFullYear() === year; d = new Date(year, d.getMonth(), d.getDate() + 1, 12)) {
      const name = activeTheme(d, rules)?.name;
      const last = out.at(-1);
      const prev = new Date(year, d.getMonth(), d.getDate() - 1, 12);
      if (name && last && last.theme === name && last.to === isoDay(prev)) last.to = isoDay(d);
      else if (name) out.push({ theme: name, label: THEMES[name].label, from: isoDay(d), to: isoDay(d) });
    }
    return out;
  }
}
