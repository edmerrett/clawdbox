# Contributing

Thanks for helping Clawd out.

## Dev loop
Work in your own clone, not in an install's checkout (`~/Tools/clawdbox` belongs to the auto-updater):
```bash
git clone https://github.com/edmerrett/clawdbox ~/src/clawdbox && cd ~/src/clawdbox
npm install
npm run dev          # daemon against a mock panel, previewer at http://127.0.0.1:7676
npm test             # unit tests (node:test), no device needed
npm run lint         # tsc --noEmit
npm run format       # prettier
```
Fire a fake hook at the running daemon:
```bash
curl -X POST -H 'Content-Type: application/json' \
  -d '{"hook_event_name":"PreToolUse","tool_name":"Read","session_id":"dev"}' http://127.0.0.1:7676/event
```

## Layout
- `src/protocol/` Divoom Classic packet encoder (original Evo). Pure functions, fully unit-tested.
- `src/daemon/` reducer (events → state), scheduler (when to switch), displays (BLE bridge, Classic link, mock), HTTP server.
- `src/anim/` sprite types, loader, and the built-in Clawd poses as ASCII art.
- `src/tools/` art importer and the hooks / launchd installers.
- `bridge/` Python BLE bridge for the newer Evo, on top of divoom-protocol.
- `menubar/` Clawdbox.app: Swift menu bar app and daemon host.
- `web/` the previewer page.

## Adding a state
1. Add the name to `STATES` (and `ACTIVITY_STATES` or `FLASH_STATES`) in `src/anim/types.ts`.
2. Draw it in `src/anim/clawd.ts` and add it to `clawdSprites()`.
3. Map events to it in `src/daemon/reducer.ts`; add a test in `test/reducer.test.ts`.
4. `npm run sprites` to regenerate `art/anims/`, then `scripts/render-gifs.py` for the README sprite GIFs.

## Art rules for LEDs
Black background, saturated colours, nothing finer than 2 px, no frame shorter than 150 ms, same feet row in every
pose. `npm test` enforces the frame-time rule.

## Supporting another Divoom device
Open an issue with: the Bluetooth name(s) it advertises, whether it pairs as a speaker, and the output of
`node dist/cli.js diag --mac <addr>` and `node dist/cli.js ble-scan`.

## Releasing
Releases are cut by CI. Nothing is tagged or built on a laptop.
1. **Actions → Prepare Release → Run workflow** on `main`, with `patch`, `minor`, `major` or an exact `X.Y.Z`. It
   bumps `package.json` and `package-lock.json`, turns `## Unreleased` in CHANGELOG.md into `## <version>` (it refuses
   an empty one), pushes `release/v<version>` and opens the release PR as a draft.
   (`node scripts/prepare-release.mjs <bump>` does the same edits locally if you would rather open the PR yourself.)
2. Review the PR and click **Ready for review**: that runs CI and CodeQL on it. (A PR the workflow token opens starts
   no workflows, and checks started any other way do not count as its required checks.) Squash-merge it once green.
3. The merge changes the version on `main`, which runs the **Release** workflow:
   - **build**: lint, format, tests, the npm build and the menu bar app build on macOS, then the npm tarball and
     `SHA256SUMS` (covering the tarball and `install.sh`). No app is attached: installs build Clawdbox.app on the Mac;
   - **tag**: signs the annotated tag `v<version>` with `RELEASE_SIGNING_KEY` (from the `release` environment,
     deployable from `main` only). It checks the signature against `scripts/release-signers` as it is now *and* as it
     was in the previous release, the copy installs actually use, before pushing the tag. This job installs nothing,
     so no dependency code runs next to the key;
   - **publish**: build provenance attestation, then the GitHub release with the CHANGELOG section as its notes.

   Installs pick it up within six hours, or at once with Check for Updates….

If a run fails part-way, fix the cause and run **Release** by hand: from `main` if the tag was not pushed, or with
the tag picked as the ref if it was (every job builds the commit the run started on). It tags only if the tag is
missing and publishes only if the release is missing. Any other change to
`package.json` re-runs the workflow, which does nothing because that version is already released.

A signed tag pushed by hand still works: the Release workflow verifies it against `scripts/release-signers` and
publishes it without tagging.

### One-time setup (repository admin)
1. Create the CI signing key **on your machine**, with no passphrase (CI cannot type one):
   `ssh-keygen -t ed25519 -N '' -C clawdbox-release-ci -f clawdbox-release-ci`.
2. Trust it: add `clawdbox-release-ci namespaces="git" <contents of clawdbox-release-ci.pub>` to
   `scripts/release-signers`. Installs read that file from the release they already run, so the key has to ship in
   a release before CI can sign one. Cut that release with a hand-signed tag (below), or the tag job refuses to
   push, because installs would refuse the tag.
3. `scripts/apply-repo-settings.sh` applies the tag ruleset (pushed `v*` tags cannot be moved or deleted), the `release`
   environment and the setting that lets Prepare Release open PRs.
4. `gh secret set RELEASE_SIGNING_KEY --env release --repo edmerrett/clawdbox < clawdbox-release-ci`, then delete
   the private key file.

To rotate the CI key, add the new key to `scripts/release-signers` in one release and remove the old one in the next.

### Tagging by hand
For the bridge release above, or if CI is unavailable. Merge the version bump first, then:
```bash
git fetch origin main --tags
git tag -s v<version> -m "clawdbox <version>" origin/main
scripts/verify-release.sh scripts/release-signers v<version> # must print Good "git" signature
git push origin v<version>
```

## Pull requests
Keep them focused. `main` only changes through squash-merged PRs, and every check must pass: lint, format and tests
on macOS and Linux with Node 20 and 22, a ruff check of the bridge, the Swift build and a live run of the menu bar
app, and CodeQL. Add a CHANGELOG entry under `## Unreleased` for anything a user would notice. A pull request that only changes Markdown or `docs/` skips
the test steps (each job still reports, so it can merge as soon as they finish).

## Repository settings
Branch and tag protection live in [`.github/rulesets/`](.github/rulesets). After changing them, a repository admin
runs `scripts/apply-repo-settings.sh` (needs the GitHub CLI) to apply them, along with the merge, Dependabot,
secret-scanning and Actions settings it lists.
