/**
 * Settings the user changes at runtime (from the menu bar or the CLI) and that must survive a
 * restart or an update. A small JSON file in the user's own application-support folder.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface Settings {
  /** Seasonal art replaces the standard idle view (see src/anim/themes.ts). */
  themes: boolean;
  /** A theme shown whatever the date (to preview it), or null: the date picks (src/anim/calendar.ts). */
  pin: string | null;
  /**
   * The themes the user has ticked (true) or unticked (false) under Choose Themes. Only explicit
   * choices are kept: an untouched theme follows its default (religious and cultural festivals off,
   * the rest on; see src/anim/themes.ts), so a theme added in a later release starts the right way.
   */
  choices: Record<string, boolean>;
  /** The user's birthday as "MM-DD" (no year), for the birthday theme; null until they set it. */
  birthday: string | null;
}

export const DEFAULT_SETTINGS: Settings = { themes: false, pin: null, choices: {}, birthday: null };

/** A month and day that exist in some year ("02-29" included), as "MM-DD". */
export function isMonthDay(v: unknown): v is string {
  const m = typeof v === 'string' ? /^(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const [mo, d] = [+m[1], +m[2]];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(2024, mo, 0)).getUTCDate();
}

const THEME_NAME = /^[a-z]{1,32}$/;

export function defaultSettingsPath(): string {
  const base =
    process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Application Support', 'clawdbox')
      : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'clawdbox');
  return join(base, 'settings.json');
}

/** Read the settings; a missing or unreadable file, or a bad field, falls back to the default. */
export function loadSettings(path: string): Settings {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  const o = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    themes: typeof o.themes === 'boolean' ? o.themes : DEFAULT_SETTINGS.themes,
    pin: typeof o.pin === 'string' && THEME_NAME.test(o.pin) ? o.pin : DEFAULT_SETTINGS.pin,
    choices: readChoices(o),
    birthday: isMonthDay(o.birthday) ? o.birthday : null,
  };
}

function readChoices(o: Record<string, unknown>): Record<string, boolean> {
  const raw = o.choices;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw).slice(0, 64)) if (THEME_NAME.test(k) && typeof v === 'boolean') out[k] = v;
  return out;
}

/** Write atomically (temp file + rename), folder 0700, file 0600. */
export function saveSettings(path: string, s: Settings): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, path);
}
