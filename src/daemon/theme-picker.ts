/**
 * Picks the theme for the panel from the system clock and the theme calendar.
 *
 * The calendar is the built-in one (src/anim/calendar.ts) unless the user keeps a
 * themes.json beside settings.json; that file is read again whenever it changes, so new
 * dates take effect within a minute, with no update and no restart.
 */
import { readFileSync, statSync } from 'node:fs';
import { CalendarRule, DEFAULT_CALENDAR, isoDay, nextTheme, parseCalendar, ruleMatches } from '../anim/calendar.js';
import { THEMES, Theme, activeTheme } from '../anim/themes.js';

export interface ThemeChoice {
  /** Themes are switched on (menu bar, `clawdbox themes on`). */
  themes: boolean;
  /** A theme shown whatever the date (to preview one), or null to follow the calendar. */
  pin: string | null;
  /** Themes the user does not want (Choose Themes in the menu bar); the calendar passes over them. */
  skip: readonly string[];
  /** The user's birthday as "MM-DD", if they have set one: the birthday theme shows that day. */
  birthday?: string | null;
}

/** One theme, for the menu bar's Choose Themes list. */
export interface ThemeEntry {
  name: string;
  label: string;
  /** Shown when in season (not skipped). */
  on: boolean;
  /** "cultural" for a religious or cultural festival: off until the user ticks it. */
  tags: string[];
  /** Its next (or current) run in the calendar, as local days; absent if not in the next year. */
  from?: string;
  to?: string;
}

export interface ThemesInfo {
  enabled: boolean;
  /** The theme on the panel now, or null (themes off, or none in season). */
  theme: string | null;
  /** The theme on the panel, or else the next one in season: what Enable Themes shows. */
  label: string;
  /** Set while a theme is pinned for preview. */
  pinned: string | null;
  /** The next theme in the calendar (of those wanted) and the day it starts. */
  next: { theme: string; label: string; from: string } | null;
  /** Every theme, whether it is wanted, and when it next shows. */
  list: ThemeEntry[];
  /** The user's birthday ("MM-DD"), or null. */
  birthday: string | null;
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
  /** Each theme's next run, worked out once a day (or when the calendar changes), not on every poll. */
  private runs: { key: string; runs: Map<string, { from: string; to: string }> } | null = null;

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
    this.runs = null;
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

  /**
   * The calendar in force for this user: their birthday first (it beats any festival that day), then
   * the calendar without the themes they skipped, so where one is passed over an overlapping one can show.
   */
  private wanted(skip: readonly string[], birthday?: string | null): CalendarRule[] {
    return [...this.withBirthday(birthday), ...this.calendar()].filter((r) => !skip.includes(r.theme));
  }

  private withBirthday(birthday?: string | null): CalendarRule[] {
    return birthday ? [{ theme: 'birthday', on: birthday }] : [];
  }

  /** The theme to lay over the standard sprites at `now`, or null for none. */
  pick(now: Date, c: ThemeChoice): Theme | null {
    if (!c.themes) return null;
    if (c.pin && Object.hasOwn(THEMES, c.pin)) return THEMES[c.pin];
    return activeTheme(now, this.wanted(c.skip, c.birthday));
  }

  info(now: Date, c: ThemeChoice): ThemesInfo {
    const theme = this.pick(now, c);
    const rules = this.wanted(c.skip, c.birthday);
    const n = nextTheme(now, rules);
    const next = n ? { theme: n.theme, label: THEMES[n.theme].label, from: n.date } : null;
    const inSeason = activeTheme(now, rules);
    const runs = this.nextRuns(now, c.birthday);
    return {
      enabled: c.themes,
      theme: theme?.name ?? null,
      // what Enable Themes would show: the theme now, else the next one wanted, else a plain word
      label: (theme ?? inSeason)?.label ?? next?.label ?? 'Seasonal',
      pinned: c.themes && c.pin && Object.hasOwn(THEMES, c.pin) ? c.pin : null,
      next,
      list: Object.values(THEMES).map((t) => ({
        name: t.name,
        label: t.label,
        on: !c.skip.includes(t.name),
        tags: [...t.tags],
        ...runs.get(t.name),
      })),
      birthday: c.birthday ?? null,
      calendar: this.source,
      ...(this.errors.length && { calendarErrors: this.errors }),
    };
  }

  /**
   * Each theme's current or next run, from today, on its own (as if nothing else were in the calendar),
   * so the menu can say "Easter: 26 - 29 Mar" whatever the user has ticked.
   */
  private nextRuns(now: Date, birthday?: string | null): Map<string, { from: string; to: string }> {
    const rules = [...this.withBirthday(birthday), ...this.calendar()];
    const key = `${isoDay(now)} ${birthday ?? ''}`;
    if (this.runs?.key === key) return this.runs.runs;
    const runs = new Map<string, { from: string; to: string }>();
    const open = new Map<string, { from: string; to: string }>();
    for (let i = 0; i <= 400 && runs.size < Object.keys(THEMES).length; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
      const day = isoDay(d);
      const today = new Set(rules.filter((r) => ruleMatches(r, d)).map((r) => r.theme));
      for (const name of Object.keys(THEMES)) {
        if (runs.has(name)) continue;
        const span = open.get(name);
        if (today.has(name)) {
          if (span) span.to = day;
          else open.set(name, { from: day, to: day });
        } else if (span) {
          runs.set(name, span);
          open.delete(name);
        }
      }
    }
    for (const [name, span] of open) if (!runs.has(name)) runs.set(name, span);
    this.runs = { key, runs };
    return runs;
  }

  /** The calendar for one year, day by day collapsed into spans: for `clawdbox themes calendar`. */
  year(
    year: number,
    skip: readonly string[] = [],
    birthday: string | null = null,
  ): { theme: string; label: string; from: string; to: string }[] {
    const rules = this.wanted(skip, birthday);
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
