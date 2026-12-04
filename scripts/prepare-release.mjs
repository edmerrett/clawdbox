#!/usr/bin/env node
// Turn the work under "## Unreleased" into a release: bump the version and date the CHANGELOG.
//   node scripts/prepare-release.mjs patch|minor|major|X.Y.Z [--dir DIR]
// Rewrites package.json, package-lock.json and CHANGELOG.md (a fresh, empty "## Unreleased" goes on
// top) and prints the new version. It refuses an empty Unreleased section, a version that does not
// move forward, and a version the CHANGELOG already has. The Prepare Release workflow runs it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const dirAt = args.indexOf('--dir');
const dir = dirAt >= 0 ? args.splice(dirAt, 2)[1] : process.cwd();
const bump = args[0];
const fail = (msg) => {
  console.error(`prepare-release: ${msg}`);
  process.exit(1);
};
if (!bump || args.length !== 1) fail('usage: prepare-release.mjs patch|minor|major|X.Y.Z [--dir DIR]');

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const pkgPath = join(dir, 'package.json');
const lockPath = join(dir, 'package-lock.json');
const logPath = join(dir, 'CHANGELOG.md');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const cur = SEMVER.exec(pkg.version);
if (!cur) fail(`package.json version "${pkg.version}" is not X.Y.Z`);
const [maj, min, pat] = cur.slice(1).map(Number);

let next;
if (bump === 'major') next = `${maj + 1}.0.0`;
else if (bump === 'minor') next = `${maj}.${min + 1}.0`;
else if (bump === 'patch') next = `${maj}.${min}.${pat + 1}`;
else if (SEMVER.test(bump)) next = bump;
else fail(`"${bump}" is not patch, minor, major or X.Y.Z`);

const n = SEMVER.exec(next).slice(1).map(Number);
const newer = n[0] - maj || n[1] - min || n[2] - pat;
if (newer <= 0) fail(`${next} is not newer than ${pkg.version}`);

const log = readFileSync(logPath, 'utf8');
const lines = log.split('\n');
const start = lines.findIndex((l) => /^## Unreleased\s*$/.test(l));
if (start < 0) fail('CHANGELOG.md has no "## Unreleased" section');
const headingVersion = (l) => /^## \[?v?(\d+\.\d+\.\d+)\b/.exec(l)?.[1];
if (lines.some((l) => headingVersion(l) === next)) fail(`CHANGELOG.md already has a ${next} section`);
let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
if (end < 0) end = lines.length;
if (!lines.slice(start + 1, end).some((l) => /^\s*[-*]\s+\S/.test(l)))
  fail('nothing to release: "## Unreleased" in CHANGELOG.md has no entries');

lines.splice(start, 1, '## Unreleased', '', `## ${next}`);
writeFileSync(logPath, lines.join('\n'));

const replaceVersion = (path, edit) => {
  const raw = readFileSync(path, 'utf8');
  const json = JSON.parse(raw);
  edit(json);
  writeFileSync(path, JSON.stringify(json, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
};
replaceVersion(pkgPath, (j) => (j.version = next));
replaceVersion(lockPath, (j) => {
  j.version = next;
  if (j.packages?.['']) j.packages[''].version = next;
});
console.log(next);
