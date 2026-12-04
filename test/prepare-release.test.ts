import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = new URL('../scripts/prepare-release.mjs', import.meta.url).pathname;

function setup(changelog: string, version = '0.5.2') {
  const dir = mkdtempSync(join(tmpdir(), 'clawdbox-prep-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'clawdbox', version }, null, 2) + '\n');
  const lock = { name: 'clawdbox', version, lockfileVersion: 3, packages: { '': { name: 'clawdbox', version } } };
  writeFileSync(join(dir, 'package-lock.json'), JSON.stringify(lock, null, 2) + '\n');
  writeFileSync(join(dir, 'CHANGELOG.md'), changelog);
  const run = (bump: string) => spawnSync(process.execPath, [script, bump, '--dir', dir], { encoding: 'utf8' });
  const read = (f: string) => readFileSync(join(dir, f), 'utf8');
  return { dir, run, read };
}

const LOG = '# Changelog\n\n## Unreleased\n\n### Added\n- a thing\n\n## 0.5.2\n\n### Fixed\n- old\n';

test('prepare-release bumps package.json, the lockfile and the CHANGELOG', (t) => {
  for (const [bump, want] of [
    ['patch', '0.5.3'],
    ['minor', '0.6.0'],
    ['major', '1.0.0'],
    ['0.7.1', '0.7.1'],
  ]) {
    const { dir, run, read } = setup(LOG);
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const r = run(bump);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), want);
    assert.equal(JSON.parse(read('package.json')).version, want);
    const lock = JSON.parse(read('package-lock.json'));
    assert.equal(lock.version, want);
    assert.equal(lock.packages[''].version, want);
    assert.equal(
      read('CHANGELOG.md'),
      `# Changelog\n\n## Unreleased\n\n## ${want}\n\n### Added\n- a thing\n\n## 0.5.2\n\n### Fixed\n- old\n`,
    );
  }
});

test('the release workflow reads the new section back as the release notes', (t) => {
  const { dir, run, read } = setup(LOG);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(run('minor').status, 0);
  const awk = spawnSync('awk', ['-v', 'v=0.6.0', '/^## /{p = index($0, v) > 0} p'], {
    input: read('CHANGELOG.md'),
    encoding: 'utf8',
  });
  assert.equal(awk.stdout, '## 0.6.0\n\n### Added\n- a thing\n\n');
});

test('prepare-release refuses what would make a bad release', (t) => {
  const cases: [string, string, RegExp][] = [
    [LOG, '0.5.2', /not newer than 0\.5\.2/],
    [LOG, '0.4.0', /not newer/],
    [LOG, 'banana', /not patch, minor, major or X\.Y\.Z/],
    ['# Changelog\n\n## Unreleased\n\n## 0.5.2\n- old\n', 'patch', /no entries/],
    ['# Changelog\n\n## 0.5.2\n- old\n', 'patch', /no "## Unreleased"/],
    ['# Changelog\n\n## Unreleased\n- new\n\n## 0.5.3\n- x\n', 'patch', /already has a 0\.5\.3 section/],
  ];
  for (const [log, bump, err] of cases) {
    const { dir, run, read } = setup(log);
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const r = run(bump);
    assert.equal(r.status, 1, `${bump}: ${r.stdout}`);
    assert.match(r.stderr, err);
    assert.equal(read('CHANGELOG.md'), log, 'nothing is written on refusal');
    assert.equal(JSON.parse(read('package.json')).version, '0.5.2');
  }
});
