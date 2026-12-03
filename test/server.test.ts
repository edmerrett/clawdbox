import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { startServers, parseHookEvent, hostAllowed } from '../src/daemon/server.js';
import { clawdSprites } from '../src/anim/clawd.js';
import { THEMES, withTheme } from '../src/anim/themes.js';
import { HookEvent } from '../src/daemon/reducer.js';
import { State } from '../src/anim/types.js';

const events: HookEvent[] = [];
const forced: [State, boolean | undefined][] = [];
let releases = 0;
let updateChecks = 0;
const themeCalls: { enabled?: boolean; pin?: string | null }[] = [];
const socketPath = join(mkdtempSync(join(tmpdir(), 'clawdbox-sock-')), 'hook.sock');
const servers = await startServers(
  { port: 0, host: '127.0.0.1', socketPath, tcpEvents: false, log: () => {} },
  {
    onEvent: (ev) => events.push(ev),
    onForce: (s, hold) => forced.push([s, hold]),
    onRelease: () => releases++,
    checkUpdates: async () => ({ updateAvailable: false, checks: ++updateChecks }),
    setThemes: (change) => {
      themeCalls.push(change);
      return { enabled: change.enabled ?? true, theme: change.enabled === false ? null : (change.pin ?? 'christmas') };
    },
    status: () => ({ current: 'idle' }),
    anims: () => clawdSprites(),
    previewHtmlPath: new URL('../web/index.html', import.meta.url).pathname,
  },
);
const port = (servers.tcp.address() as AddressInfo).port;
const base = `http://127.0.0.1:${port}`;
after(() => servers.close());

const post = (path: string, body: string, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
  fetch(base + path, { method: 'POST', body, headers });

/** POST over the Unix socket, the way the installed hook's curl does. */
function postSocket(body: string, headers: Record<string, string> = { 'content-type': 'application/json' }): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ socketPath, path: '/event', method: 'POST', headers: { host: 'clawdbox', ...headers } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode ?? 0));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('parseHookEvent accepts objects and rejects everything else', () => {
  assert.deepEqual(parseHookEvent('{"hook_event_name":"Stop"}'), { hook_event_name: 'Stop' });
  assert.deepEqual(parseHookEvent(''), {});
  assert.equal(parseHookEvent('null'), null);
  assert.equal(parseHookEvent('[]'), null);
  assert.equal(parseHookEvent('"str"'), null);
  assert.equal(parseHookEvent('{"session_id": 42}'), null);
  assert.equal(parseHookEvent('{bad'), null);
});

test('hostAllowed accepts loopback names on our port and nothing else', () => {
  assert.ok(hostAllowed('127.0.0.1:7676', 7676, false));
  assert.ok(hostAllowed('localhost:7676', 7676, false));
  assert.ok(hostAllowed('[::1]:7676', 7676, false));
  assert.ok(!hostAllowed('127.0.0.1:7677', 7676, false));
  assert.ok(!hostAllowed('attacker.example:7676', 7676, false));
  assert.ok(!hostAllowed(undefined, 7676, false));
  assert.ok(hostAllowed('anything', 7676, true), 'the socket is already private');
});

test('hook events arrive over the Unix socket and answer 204', async () => {
  assert.equal(await postSocket(JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Read', session_id: 's' })), 204);
  assert.equal(events.at(-1)?.tool_name, 'Read');
  assert.equal(await postSocket('null'), 400);
  assert.equal(await postSocket('{}', { 'content-type': 'text/plain' }), 415);
});

test('the TCP port does not accept hook events unless tcpEvents is on', async () => {
  const res = await post('/event', JSON.stringify({ hook_event_name: 'Stop', session_id: 's' }));
  assert.equal(res.status, 404);
});

test('requests with a foreign Host are refused (DNS rebinding)', async () => {
  // fetch() will not override Host, so use the raw client like a rebinding page's browser would
  const status = await new Promise<number>((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path: '/state', headers: { host: 'attacker.example:' + port } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode ?? 0));
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 421);
});

test('cross-origin POSTs are refused', async () => {
  const res = await post('/show/idle', '', { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  const ok = await post('/show/writing', '', { origin: `http://127.0.0.1:${port}` });
  assert.equal(ok.status, 200);
  assert.deepEqual(forced.at(-1), ['writing', false]);
});

test('/show?hold=1 holds, /release releases, /update-check checks now', async () => {
  assert.equal((await post('/show/thinking?hold=1', '')).status, 200);
  assert.deepEqual(forced.at(-1), ['thinking', true]);
  assert.equal((await post('/release', '')).status, 200);
  assert.equal(releases, 1);
  assert.equal((await post('/release', '', { origin: 'https://evil.example' })).status, 403);
  assert.equal(releases, 1);
  assert.deepEqual(await (await post('/update-check', '')).json(), { updateAvailable: false, checks: 1 });
  assert.equal((await post('/update-check', '', { origin: 'https://evil.example' })).status, 403);
  assert.equal(updateChecks, 1);
});

test('/show validates the state; /state, /anims and / serve with security headers', async () => {
  assert.equal((await post('/show/nope', '')).status, 400);
  assert.deepEqual(await (await fetch(base + '/state')).json(), { current: 'idle' });
  const anims = (await (await fetch(base + '/anims')).json()) as Record<string, { frames: unknown[] }>;
  assert.ok(anims.idle.frames.length > 1);
  const page = await fetch(base + '/');
  assert.match(page.headers.get('content-type') ?? '', /text\/html/);
  assert.match(page.headers.get('content-security-policy') ?? '', /default-src 'self'/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(base + '/nothing')).status, 404);
});

test('/themes turns themes on and off, validates its flag and refuses cross-origin', async () => {
  assert.deepEqual(await (await post('/themes?enabled=1', '')).json(), { enabled: true, theme: 'christmas' });
  assert.deepEqual(await (await post('/themes?enabled=0', '')).json(), { enabled: false, theme: null });
  assert.equal((await post('/themes?enabled=yes', '')).status, 400);
  assert.equal((await post('/themes', '')).status, 400);
  assert.equal((await post('/themes?enabled=1', '', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(base + '/themes?enabled=1')).status, 404, 'GET does not toggle');
  assert.deepEqual(themeCalls, [{ enabled: true }, { enabled: false }]);
});

test('/themes pins a theme for preview, and auto unpins; unknown themes are refused', async () => {
  themeCalls.length = 0;
  assert.deepEqual(await (await post('/themes?pin=halloween', '')).json(), { enabled: true, theme: 'halloween' });
  assert.equal((await post('/themes?enabled=1&pin=auto', '')).status, 200);
  assert.equal((await post('/themes?pin=hogmanay', '')).status, 400);
  assert.equal((await post('/themes?pin=constructor', '')).status, 400, 'not fooled by Object.prototype');
  assert.deepEqual(themeCalls, [{ pin: 'halloween' }, { enabled: true, pin: null }]);
});

test('/themes?theme=&on= wants or skips one theme, and validates both', async () => {
  themeCalls.length = 0;
  assert.equal((await post('/themes?theme=easter&on=0', '')).status, 200);
  assert.equal((await post('/themes?theme=easter&on=1', '')).status, 200);
  assert.equal((await post('/themes?theme=easter', '')).status, 400, 'on is required');
  assert.equal((await post('/themes?on=1', '')).status, 400, 'theme is required');
  assert.equal((await post('/themes?theme=easter&on=maybe', '')).status, 400);
  assert.equal((await post('/themes?theme=__proto__&on=0', '')).status, 400);
  assert.equal((await post('/themes?theme=easter&on=0', '', { origin: 'https://evil.example' })).status, 403);
  assert.deepEqual(themeCalls, [{ want: { theme: 'easter', on: false } }, { want: { theme: 'easter', on: true } }]);
});

test('/themes?birthday= sets or forgets the birthday, and refuses days that do not exist', async () => {
  themeCalls.length = 0;
  assert.equal((await post('/themes?birthday=05-14', '')).status, 200);
  assert.equal((await post('/themes?birthday=none', '')).status, 200);
  assert.equal((await post('/themes?birthday=02-30', '')).status, 400);
  assert.equal((await post('/themes?birthday=5-14', '')).status, 400);
  assert.equal((await post('/themes?birthday=05-14', '', { origin: 'https://evil.example' })).status, 403);
  assert.deepEqual(themeCalls, [{ birthday: '05-14' }, { birthday: null }]);
});

test('/anims follows a swapped animation set', async () => {
  let set = clawdSprites();
  const s3 = await startServers(
    { port: 0, host: '127.0.0.1', log: () => {} },
    {
      onEvent: () => {},
      onForce: () => {},
      onRelease: () => {},
      checkUpdates: async () => ({}),
      setThemes: () => ({}),
      status: () => ({}),
      anims: () => set,
      previewHtmlPath: '/dev/null',
    },
  );
  try {
    const p3 = (s3.tcp.address() as AddressInfo).port;
    const get = async () => (await (await fetch(`http://127.0.0.1:${p3}/anims`)).json()) as Record<string, { frames: unknown[] }>;
    const before = await get();
    set = withTheme(set, THEMES.christmas);
    const after = await get();
    assert.notEqual(after.idle.frames.length, before.idle.frames.length);
    assert.deepEqual(after.running, before.running);
  } finally {
    s3.close();
  }
});

test('oversize bodies get 413 when TCP events are enabled', async () => {
  const s2 = await startServers(
    { port: 0, host: '127.0.0.1', tcpEvents: true, log: () => {} },
    {
      onEvent: () => {},
      onForce: () => {},
      onRelease: () => {},
      checkUpdates: async () => ({}),
      setThemes: () => ({}),
      status: () => ({}),
      anims: () => clawdSprites(),
      previewHtmlPath: '/dev/null',
    },
  );
  const p2 = (s2.tcp.address() as AddressInfo).port;
  const res = await fetch(`http://127.0.0.1:${p2}/event`, {
    method: 'POST',
    body: 'x'.repeat(1_100_000),
    headers: { 'content-type': 'application/json' },
  });
  assert.equal(res.status, 413);
  s2.close();
});
