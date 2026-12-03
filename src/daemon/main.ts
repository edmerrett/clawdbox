import { downtimeTracker } from './downtime.js';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Anim, IDLE_STAGES, STATES, State, isActivityState, isFlashState, isIdleStage, loopMs } from '../anim/types.js';
import { loadAnimSet } from '../anim/load.js';
import { clawdSprites } from '../anim/clawd.js';
import { Device } from './device.js';
import { BleDisplay } from './ble-display.js';
import { Display } from './display.js';
import { Link, MockLink, RfcommLink, SerialLink } from './link.js';
import { HookEvent, Reducer } from './reducer.js';
import { DEFAULT_SCHEDULER, Scheduler } from './scheduler.js';
import { ThemeChange, startServers } from './server.js';
import { UpdateChecker } from './update-check.js';
import { readFileSync } from 'node:fs';
import { Theme, skippedThemes, withTheme } from '../anim/themes.js';
import { defaultCalendarPath } from '../anim/calendar.js';
import { ThemePicker } from './theme-picker.js';
import { defaultSettingsPath, loadSettings, saveSettings } from './settings.js';

export interface DaemonConfig {
  /** Unix socket that receives hook events (default ~/Library/Application Support/clawdbox/hook.sock). */
  socketPath?: string;
  /** Also accept POST /event over TCP, for Claude Code's native http hooks (less private). */
  tcpEvents: boolean;
  mac?: string;
  serial?: string;
  /** Newer Evo generation: drive it over BLE via the Python bridge. */
  ble?: boolean;
  bleAddress?: string;
  bleMode?: 'upload' | 'stream' | 'slots';
  bleSelect?: string;
  python?: string;
  channel?: number;
  mock: boolean;
  port: number;
  host: string;
  animsDir?: string;
  /** Panel brightness applied on every connect (0-100). */
  brightness: number;
  minHoldMs: number;
  /** A thinking/reading/writing session silent this long is taken to be interrupted and goes idle. */
  idleAfterMs: number;
  /** The same for running and needs-you, which are silent for good reason; a longer wait. */
  waitAfterMs: number;
  flashMs: number;
  doneAfterMs: number;
  idleStageAfterMs: number;
  idleStageCycleMs: number;
  sessionTtlMs: number;
  /** Where runtime settings (themes on/off) are kept (default ~/Library/Application Support/clawdbox/settings.json). */
  settingsPath?: string;
  /** The user's theme calendar, if any (default themes.json beside settings.json). */
  calendarPath?: string;
  /** Check origin/main for updates (every 6 h) and report it in /state. */
  updateCheck: boolean;
  verbose: boolean;
}

/** More live sessions than this is a bug or abuse; the oldest are forgotten first. */
const MAX_SESSIONS = 64;
/** How often the daemon (and the optional launchd updater) look for a newer clawdbox. */
export const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Scheduler tick. */
const TICK_MS = 100;

export const DEFAULT_CONFIG: DaemonConfig = {
  tcpEvents: false,
  mock: false,
  brightness: 100,
  port: 7676,
  host: '127.0.0.1',
  minHoldMs: DEFAULT_SCHEDULER.minHoldMs,
  idleAfterMs: 60_000,
  waitAfterMs: 5 * 60_000,
  flashMs: DEFAULT_SCHEDULER.flashMs,
  doneAfterMs: 10_000,
  idleStageAfterMs: DEFAULT_SCHEDULER.idleStageAfterMs,
  idleStageCycleMs: DEFAULT_SCHEDULER.idleStageCycleMs,
  sessionTtlMs: 6 * 60 * 60 * 1000,
  updateCheck: true,
  verbose: false,
};

export function repoRoot(): string {
  // src/daemon/main.ts -> repo root (works from dist/ too)
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..');
}

/** Where hook events are received. Lives under the user's home, directory mode 0700, socket 0600. */
export function defaultSocketPath(): string {
  const base =
    process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Application Support', 'clawdbox')
      : join(process.env.XDG_RUNTIME_DIR ?? join(homedir(), '.local', 'state'), 'clawdbox');
  return join(base, 'hook.sock');
}

export function packageVersion(): string {
  try {
    return (JSON.parse(readFileSync(join(repoRoot(), 'package.json'), 'utf8')) as { version: string }).version;
  } catch {
    return '0.0.0';
  }
}

export async function runDaemon(cfg: DaemonConfig): Promise<void> {
  const log = (m: string) => console.log(`${new Date().toISOString()} ${m}`);
  const debug = cfg.verbose ? log : () => {};

  let base: Record<State, Anim>;
  if (cfg.animsDir) {
    base = loadAnimSet(cfg.animsDir);
    log(`loaded animations from ${cfg.animsDir}`);
  } else {
    base = clawdSprites();
    log('using built-in Clawd sprites (pass --anims <dir> for your own)');
  }
  const settingsPath = cfg.settingsPath ?? defaultSettingsPath();
  const settings = loadSettings(settingsPath);
  const picker = new ThemePicker(cfg.calendarPath ?? defaultCalendarPath(), log);
  /** The theme the panel's set was drawn with (null: none). */
  /** What the picker needs from the settings: on/off, a pin, and the themes to pass over. */
  const choice = () => ({
    themes: settings.themes,
    pin: settings.pin,
    skip: skippedThemes(settings.choices),
    birthday: settings.birthday,
  });
  let theme: Theme | null = picker.pick(new Date(), choice());
  /** What the panel plays: the base set, with the theme in season laid over it while themes are on. */
  let anims = withTheme(base, theme);
  const describe = () =>
    !settings.themes
      ? 'off'
      : theme
        ? `on: ${theme.label}${settings.pin && theme.name === settings.pin ? ' (pinned)' : ''}`
        : 'on: none in season today';
  if (settings.themes) log(`themes ${describe()}`);
  const loops = () => Object.fromEntries(Object.entries(anims).map(([k, a]) => [k, loopMs(a)])) as Record<State, number>;

  const panelDown = downtimeTracker();
  let device: Display;
  if (cfg.ble) {
    device = new BleDisplay({
      address: cfg.bleAddress,
      mode: cfg.bleMode,
      select: cfg.bleSelect,
      brightness: cfg.brightness,
      python: cfg.python,
      repoRoot: repoRoot(),
      log,
    });
  } else {
    let link: Link;
    if (cfg.mock) link = new MockLink(cfg.verbose ? log : undefined);
    else if (cfg.serial) link = new SerialLink(cfg.serial, log);
    else {
      if (!cfg.mac)
        throw new Error('--ble, --mac XX:XX:XX:XX:XX:XX or --serial /dev/cu.… is required (or --mock). Run "clawdbox discover".');
      link = new RfcommLink(cfg.mac, cfg.channel, 15_000, log);
    }
    device = new Device(link, { brightness: cfg.brightness, log, debug });
  }
  device.prepare(anims);
  // After a link drop the panel may be showing the Divoom clock; put Clawd back.
  device.onReconnect = () => {
    const state = sched.current;
    log(`link is back; re-showing ${state}`);
    device.show(state).catch((e) => debug(`re-show failed: ${(e as Error).message}`));
  };

  const reducer = new Reducer({ doneAfterMs: cfg.doneAfterMs });
  const sched = new Scheduler({
    minHoldMs: cfg.minHoldMs,
    maxBoundaryWaitMs: DEFAULT_SCHEDULER.maxBoundaryWaitMs,
    flashMs: cfg.flashMs,
    idleStageAfterMs: cfg.idleStageAfterMs,
    idleStageCycleMs: cfg.idleStageCycleMs,
    loopMs: loops(),
  });
  /** Push the current state again (its art changed) at the next tick. */
  let reshow = false;
  const themesInfo = () => picker.info(new Date(), choice());
  /** Swap the panel's set if the theme due now (switch, pin, date, calendar file) is not the one it has. */
  const retheme = () => {
    const due = picker.pick(new Date(), choice());
    if (due === theme) return;
    theme = due;
    const before = anims;
    anims = withTheme(base, theme);
    device.prepare(anims);
    sched.setLoopMs(loops());
    // only the state on the panel matters; the rest are picked up when they are next shown
    if (anims[sched.current] !== before[sched.current]) reshow = true;
    log(`themes ${describe()}`);
  };
  const setThemes = (change: ThemeChange) => {
    let choices = settings.choices;
    if (change.want && choices[change.want.theme] !== change.want.on) {
      choices = { ...choices, [change.want.theme]: change.want.on };
    }
    const next = {
      themes: change.enabled ?? settings.themes,
      pin: change.pin === undefined ? settings.pin : change.pin,
      choices,
      birthday: change.birthday === undefined ? settings.birthday : change.birthday,
    };
    if (
      next.themes !== settings.themes ||
      next.pin !== settings.pin ||
      next.choices !== settings.choices ||
      next.birthday !== settings.birthday
    ) {
      if (change.birthday !== undefined) log(`birthday ${change.birthday ?? 'forgotten'}`);
      if (change.want) log(`theme ${change.want.theme} ${change.want.on ? 'wanted' : 'skipped'}`);
      Object.assign(settings, next);
      try {
        saveSettings(settingsPath, settings);
      } catch (e) {
        log(`could not save settings to ${settingsPath}: ${(e as Error).message}`);
      }
    }
    retheme();
    return themesInfo();
  };
  /** The clock (and the calendar file) are looked at this often, so a new day's theme arrives on its own. */
  const themeClock = setInterval(retheme, 60_000);
  themeClock.unref();

  let forced: State | null = null;
  let forcedAt = 0;
  /** A held force stays on the panel, hook events or not, until released. */
  let held = false;
  const aggregate = (now: number) => reducer.aggregate(now, cfg.idleAfterMs);
  /** Put `s` on the panel (flashes, activity states and the long-idle stages each go there differently). */
  const applyForce = (s: State, now: number) => {
    if (isFlashState(s)) sched.flash(s, now);
    else if (isActivityState(s)) sched.setTarget(s, now);
    else if (isIdleStage(s)) {
      // long-idle stage: pretend we've been idle long enough
      sched.setTarget('idle', now - cfg.idleStageAfterMs - cfg.idleStageCycleMs * IDLE_STAGES.indexOf(s));
    }
  };
  const onEvent = (ev: HookEvent) => {
    const now = Date.now();
    const { action, flash } = reducer.apply(ev, now);
    debug(
      `event ${ev.hook_event_name ?? '?'} ${ev.tool_name ?? ''} ${ev.notification_type ?? ''} -> ${JSON.stringify(action)}${flash ? ` flash=${flash}` : ''} agg=${aggregate(now)}${held ? ` (held ${forced})` : ''}`,
    );
    // the reducer keeps tracking sessions, but a held force keeps the panel
    if (held) return;
    forced = null;
    sched.setTarget(aggregate(now), now);
    if (flash) sched.flash(flash, now);
  };
  const onForce = (s: State, hold = false) => {
    const now = Date.now();
    forced = s;
    forcedAt = now;
    held = hold;
    sched.clearFlash();
    applyForce(s, now);
    log(`forced ${s}${hold ? ' (held until released)' : ''}`);
  };
  const onRelease = () => {
    if (!forced) return;
    log(`released ${forced}`);
    forced = null;
    held = false;
    const now = Date.now();
    sched.clearFlash();
    sched.setTarget(aggregate(now), now);
  };

  const updates = new UpdateChecker(repoRoot(), packageVersion(), log);
  if (cfg.updateCheck) updates.start(UPDATE_INTERVAL_MS);

  const previewHtmlPath = join(repoRoot(), 'web', 'index.html');
  const servers = await startServers(
    { port: cfg.port, host: cfg.host, socketPath: cfg.socketPath ?? defaultSocketPath(), tcpEvents: cfg.tcpEvents, log },
    {
      onEvent,
      onForce,
      onRelease,
      checkUpdates: () => updates.check(),
      setThemes,
      anims: () => anims,
      status: () => ({
        current: sched.current,
        pending: sched.pending,
        forced,
        held: forced !== null && held,
        transport: cfg.mock ? 'mock' : cfg.ble ? `ble ${cfg.bleMode ?? 'stream'}` : cfg.serial ? 'serial' : 'rfcomm',
        sessions: Object.fromEntries(reducer.sessions),
        states: STATES,
        device: {
          label: device.label,
          connected: device.connected,
          pushes: device.pushes,
          lastError: device.lastError,
          downSec: panelDown(device.connected),
        },
        uptimeSec: Math.round(process.uptime()),
        update: updates.info,
        themes: themesInfo(),
      }),
      previewHtmlPath,
    },
  );

  let busy = false;
  // Show idle right away so the panel is never blank (servers are up, so a port clash
  // has already been handled before the bridge takes the panel's single BLE link).
  busy = true;
  device
    .show('idle')
    .then(() => sched.shown('idle', Date.now()))
    .catch((e) => debug(`initial show failed: ${(e as Error).message}`))
    .finally(() => {
      busy = false;
    });

  // A display hiccup must never take the daemon (and the hooks' endpoint) down,
  // but a real bug should be visible in the log with its stack.
  process.on('unhandledRejection', (e) => log(`unhandled rejection: ${(e as Error)?.stack ?? String(e)}`));
  process.on('uncaughtException', (e) => log(`uncaught exception: ${e.stack ?? e.message}`));

  const tick = setInterval(async () => {
    const now = Date.now();
    const dropped = reducer.prune(now, cfg.sessionTtlMs, MAX_SESSIONS);
    if (dropped.length) {
      log(`dropped stale sessions: ${dropped.join(', ')}`);
    }
    // No hook fires when a turn is interrupted, so silence is the only sign of it.
    const expired = reducer.expire(now, cfg.idleAfterMs, cfg.waitAfterMs);
    if (expired.length) log(`no events for a while; treating as idle: ${expired.join(', ')}`);
    if (forced && held) {
      // keep it up: a flash would end and an idle stage would move on by themselves
      if (sched.pending !== forced) applyForce(forced, now);
    } else {
      if (forced && sched.current !== forced && sched.pending !== forced) forced = null;
      // a previewed busy state does not outstay a real one
      if (forced && forced !== 'idle' && isActivityState(forced) && now - forcedAt > cfg.idleAfterMs) forced = null;
    }
    // Sessions expire, and a quiet `running` one yields to an active one, with time alone; keep the panel in step.
    if (!forced && sched.target !== aggregate(now)) sched.setTarget(aggregate(now), now);
    if (busy) return;
    let next = sched.tick(now);
    if (!next && reshow) next = sched.current;
    reshow = false;
    if (!next) return;
    busy = true;
    try {
      await device.show(next);
      sched.shown(next, Date.now());
    } catch (e) {
      debug(`show failed: ${(e as Error).message}`);
    } finally {
      busy = false;
    }
  }, TICK_MS);

  let stopping = false;
  const shutdown = () => {
    if (stopping) process.exit(1);
    stopping = true;
    log('shutting down');
    clearInterval(tick);
    clearInterval(themeClock);
    updates.stop();
    device.close();
    servers.close();
    servers.tcp.closeAllConnections();
    servers.socket?.closeAllConnections();
    // the bridge disconnects the panel on SIGTERM; give it a moment, then go
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  if (process.env.CLAWDBOX_SUPERVISED) {
    // Clawdbox.app spawned us; if it is gone (crash, kill -9), stop rather than hold the panel hostage.
    const parent = process.ppid;
    setInterval(() => {
      if (process.ppid !== parent) {
        log('supervising app is gone; stopping');
        shutdown();
      }
    }, 2000).unref();
  }
}
