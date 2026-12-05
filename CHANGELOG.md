# Changelog

## Unreleased

## 0.6.1

### Fixed
- The installer uses the `python3` and `node` first on your PATH (pyenv, nvm, asdf…). Before, it put the system
  folders first, so with pyenv it found macOS's Python 3.9 and stopped, asking for 3.10 or newer.

## 0.6.0

### Added
- **Themes follow the calendar.** Enable Themes now shows the theme in season, read off the system clock: Christmas
  (1-26 Dec), Happy New Year (31 Dec-1 Jan), Valentine's Day (14 Feb), Easter (Good Friday-Easter Monday), Holi (the
  bonfire night to the day after the day of colours), Diwali (Dhanteras to Bhai Dooj), Hanukkah (the eight nights),
  Chinese New Year (the Eve and first week), Ramadan, Eid (al-Fitr and al-Adha), Halloween (25-31 Oct) and your
  birthday. Easter, Holi, Diwali, Hanukkah, Chinese New Year, Ramadan and Eid are worked out each year (Holi, Diwali
  and Chinese New Year from the moon and the Sun, Hanukkah from the Hebrew calendar), so no update is needed when they
  move. Out of season you get the standard idle.
- Eleven new idle animations, most of them little stories: Clawd trotting on to light a New Year rocket that bursts
  into a big "HNY"; a Valentine's heart that grows, beats and bursts; an Easter egg that rocks, cracks and hatches a
  chick; Clawd covered in colour at Holi, then shaking it off; a Diwali diya and sparkler; a Hanukkah menorah lit
  candle by candle beside a spinning dreidel; Chinese New Year firecrackers going off one by one under red lanterns; a
  Ramadan lantern under the crescent moon; Clawd jumping for joy at Eid; a Halloween jack-o'-lantern; and a birthday
  cake whose candles he blows out.
- **Choose Themes** in the menu bar: tick the themes you celebrate, untick the rest (also `clawdbox themes list |
  enable <theme> | disable <theme>` and `POST /themes?theme=<theme>&on=1|0`). Religious and cultural festivals
  (Easter, Holi, Diwali, Hanukkah, Chinese New Year, Ramadan, Eid) carry a `cultural` tag and start unticked;
  Christmas, New Year, Valentine's Day, Halloween and Birthday start ticked. An unticked theme is passed over, so an
  overlapping one (or the standard idle) shows instead.
- **Set Birthday…** (in Choose Themes; `clawdbox themes birthday MM-DD | none`, `POST /themes?birthday=`): only the
  day and month are kept, and on the day the birthday theme beats any festival.
- A `themes.json` beside settings.json replaces the built-in dates; edits apply within a minute, no restart.
- `clawdbox themes calendar [year]` lists the dates; `clawdbox themes pin <theme>` previews one out of season and
  `clawdbox themes auto` goes back to the calendar (also `POST /themes?pin=<theme>|auto`).
- `/state`'s `themes` gains `pinned`, `next` (the next wanted theme and its first day), `list` (every theme, whether
  it is wanted, and its next dates) and `calendar` (where the dates came from).

### Changed
- Releases are tagged, signed and published by GitHub Actions. Installs now also trust the CI release key
  (`clawdbox-release-ci` in `scripts/release-signers`) alongside the original one; tags signed by neither are still
  refused.
- GitHub releases no longer attach a `Clawdbox.app` zip. The app only runs with the checkout `install.sh` sets up,
  which builds it on your Mac, so installs and updates are unchanged.

## 0.5.2

### Fixed
- The **Enable Themes** switch turns your accent colour (blue by default) when it is on. The system switch only
  takes the accent colour in the active window, and a menu bar app's menu never is one, so it stayed grey. Clawdbox
  now draws the switch itself.

## 0.5.1

### Changed
- **Enable Themes** is now an on/off switch in the menu instead of a ticked item. Flipping it keeps the menu open,
  so you see the digital Divoom change straight away. Clicking its label flips it too.

### Fixed
- An update that rebuilds the menu bar app now always runs the new build. Before, the old app could keep running
  (with only the daemon restarted), so a new menu item such as Enable Themes did not appear until you quit Clawdbox.
  The app now relaunches itself when its bundle is replaced, and the updater restarts any Clawdbox still running
  from before the rebuild (this is what gets 0.5.0 apps onto 0.5.1).

## 0.5.0

### Added
- **Enable Themes** in the menu bar menu: seasonal art in place of the standard idle view. The first theme is
  Christmas: Clawd in a Santa hat beside a Christmas tree with twinkling fairy lights, a star and a present, while
  snow falls. Only `idle` changes; every other state, and when Clawd switches, stays the same. The panel and the
  menu's digital Divoom switch at once, and the choice is saved (`settings.json` in Clawdbox's Application Support
  folder) so it survives restarts and updates. Also `clawdbox themes on|off`, and `POST /themes?enabled=1|0`; `/state`
  reports `themes`.
- **Clawdbox for Claude Code** (`mod/`): the menu bar's digital Divoom as a Claude Code mod, in a pane on the right
  of the chat. Clawd follows the session from Claude Code's own events, with the daemon's rules and the same thirteen
  animations, and needs no panel, daemon or Mac. In the terminal it is a Raster repainted frame by frame; in the
  desktop app, VS Code and mobile it is an animated SVG of the TimeBox. Install it with
  `/plugin install clawdbox --marketplace edmerrett/clawdbox` (the repository is now a Claude Code marketplace,
  `.claude-plugin/marketplace.json`), then `/clawdbox` opens it and `/clawdbox close` hides it.
- `npm run mod:sprites` regenerates the mod's sprites from `art/anims`, and `npm test` checks they are in sync.

## 0.4.8

### Changed
- Build tooling: TypeScript 7 (the native compiler) and the Node 26 type definitions. Dependabot updated the
  workflows' GitHub Actions too (checkout, setup-node, setup-python and upload-artifact to v7), still pinned to
  commit SHAs. Nothing changes in what runs on your Mac. The first update after this downloads the new compiler for
  your platform.

## 0.4.7

### Security
- Repository protection as code. `.github/rulesets/` holds two rulesets. One protects `main`: changes go through
  squash-merged PRs, every CI job and CodeQL must pass, and force-push and deletion are blocked. The other means only
  admins can create, move or delete `v*` tags. `scripts/apply-repo-settings.sh` applies them, along with squash-only
  merges, Dependabot alerts and security updates, secret scanning with push protection, private vulnerability
  reporting, and read-only workflow tokens by default.
- CodeQL scans the TypeScript, the Python bridge and the workflows on every PR and weekly. Dependabot proposes npm,
  pip and GitHub Actions updates weekly.
- The release workflow checks the tag's signature against `scripts/release-signers` before building, as installs
  do. It publishes build provenance attestations for the app zip, the npm tarball and `install.sh` (verify with
  `gh attestation verify FILE --repo edmerrett/clawdbox`), and gets write access only in that job.
- Workflows check out without keeping git credentials, have timeouts, and cancel superseded PR runs.
- CODEOWNERS, a PR template, a bug report form, and a private route for vulnerability reports.

### Changed
- README rewritten for how clawdbox works now: all thirteen states, the menu bar's connecting, no-panel and updating
  states, automatic and on-demand updates, troubleshooting (Bluetooth prompts, the background-activity notice, a
  panel that won't connect), and a security summary. INSTALL, SECURITY, CONTRIBUTING (release steps, working in a
  separate clone) and the art guide were brought up to date, and broken doc links fixed. The docs no longer offer
  `clawdbox update --main`, which never passed `--main` on; use `scripts/update.sh --main`.

### Fixed
- macOS no longer asks for Bluetooth again after every update. The permission is tied to the app's code signature,
  and the ad-hoc signature changed with every rebuild. `menubar/make-signing-cert.sh` (run once per Mac) creates a
  self-signed "Clawdbox Local Signing" certificate in the login keychain, and `menubar/build.sh` signs Clawdbox.app
  with it whenever it exists, so the signature's identity stays the same across updates. `CLAWDBOX_SIGN_IDENTITY`
  picks another identity. `install.sh` creates the certificate. Without one the build is ad-hoc signed as before,
  and says so.

## 0.4.6

### Added
- The menu bar shows when Clawdbox is connecting to the Divoom. Instead of "idle (no panel)" while Bluetooth comes up,
  it reads "connecting…" with a pulsing icon, and the menu says "Connecting to the Divoom over Bluetooth…". After
  45 seconds without a connection it reads "no panel", and the menu says it can't reach the Divoom (with the last
  error), to check it is switched on and nearby, and that it is still retrying. The daemon's `/state` gains
  `device.downSec`, how long the panel has been unreachable.

### Changed
- Install Update… shows what it is doing. While it runs, the menu shows the update's current step (checking the
  signature, installing dependencies, building, rebuilding Clawdbox.app, restarting) instead of a fixed
  "Installing update…" line. When it ends without restarting Clawdbox, you get a dialog: "Nothing to install" when
  the build is already current (and the stale "update available" line goes away), or "Update failed" naming the step
  it stopped at. When it installed without a restart, the daemon is restarted so the new build runs.

### Fixed
- Updates installed but never took effect when Clawdbox.app had been started outside launchd (opened by hand, or by
  an old login item): `update.sh` could not restart it, so the old daemon kept running, Check for Updates… said
  "up to date" on the old version, and Install Update… did nothing. `update.sh` now restarts Clawdbox.app in that
  case, and Install Update… restarts a daemon that still reports an older version than the installed checkout.

## 0.4.5

### Fixed
- Check for Updates… said "up to date" on an old build when the installed checkout had been `git pull`ed without
  rebuilding: the check compared the newest release with git HEAD. It now compares with the commit the running build
  came from (`dist/.built-commit`, falling back to HEAD), and `scripts/update.sh` decides whether to rebuild
  Clawdbox.app and the bridge from what changed since that build, not since HEAD.

## 0.4.4

### Fixed
- macOS no longer announces "“Clawdbox” can run in the background" at every login. Both launch agents now carry
  `AssociatedBundleIdentifiers` (`com.clawdbox.app`), so Background Task Management ties them to Clawdbox.app by
  bundle id instead of by the ad-hoc signature that changes with every build. `install-launchd` leaves an unchanged
  plist alone instead of rewriting it, and the updater adds the key to agents installed by earlier versions (it takes
  effect at the next login). If the notice still shows after that, stale entries from earlier installs are left in
  the Login Items database: `sfltool resetbtm`, then restart.

## 0.4.3

### Removed
- The "Updated to … (was …)" menu line after a background update. The version line already shows what is running;
  an update you start with Install Update… still ends with a dialog.

## 0.4.2

### Security
- Updates are signature-checked. `scripts/update.sh` (the six-hourly updater and Install Update…) installs a release
  tag only if it is an annotated tag signed by a key in `scripts/release-signers`, read from the installed checkout;
  push access to the repository is no longer enough to ship an update. `scripts/verify-release.sh` does the check,
  pins `ssh-keygen` as the verifier and refuses a tag object replayed under another name. `--main` is unchecked.

## 0.4.1

### Changed
- Updates you can see. The menu shows the installed version. Check for Updates… answers in a dialog (up to date, or
  the new version with Install Now) instead of a menu line you only saw by reopening the menu. While an
  update installs the menu bar reads "updating…"; when the new version is running a dialog says so (with What's New),
  and a failed update offers its log. Updates the background updater installs show as "Updated to … (was …)" in the
  menu. "Update available" names versions rather than commits; the daemon's update info gains `latestVersion`.

## 0.4.0

### Added
- Menu bar: Check for Updates… asks the daemon to look for a newer release now (`POST /update-check`) and says
  whether you are up to date, instead of waiting for the 6-hourly check.
- Force State now holds: the picked state stays on the panel (ticked in the menu) through hook events, flashes and
  idle stages until you pick Release, or the same state again. Previously a force lasted only until the next hook
  event and there was no way to undo it. The daemon gains `POST /show/<state>?hold=1` and `POST /release`, the CLI
  `clawdbox show <state> --hold` and `clawdbox release`; `/state` reports `held`. A plain `/show/<state>` (the
  previewer, `clawdbox show`) still lasts until the next hook event.

### Fixed
- A panel switched off (or out of range) while idle was still shown as connected in the menu bar. The BLE bridge now
  checks the link every 3 s, reports `disconnected` to the daemon and reconnects; Clawd is put back when the panel
  returns. With `--serial`, a device that hangs up now closes the link instead of being read forever, and Classic
  links reconnect straight away rather than at the next hook event.

### Removed
- The animated explainer video and its tooling (`docs/promo`, `scripts/render-promo.mjs`, `scripts/make-voice.sh`)
  and the unused `assets/icon-preview.png`. The README hero is now the all-states sprite GIF.

## 0.3.0

### Added
- A small digital Divoom at the top of the menu bar menu: a 16×16 LED panel that plays the animation for the current
  state while the menu is open, dimmed when the real panel is disconnected. `Clawdbox --check --snapshot <file>` saves
  it as a PNG.

### Fixed
- Stopping a turn (Esc / the stop button) left its state on the panel. Claude Code fires no hook on an interrupt,
  and the only fallback was one 90 s silence timer shared by every session, so events from any other session kept
  an interrupted one alive and, because the most urgent state wins, it kept the panel from them. Staleness is now
  tracked per session: thinking/reading/writing go idle after 60 s of silence (`--idle-ms`), running and needs-you
  after 5 min (`--wait-ms`, new), and a `running` session silent for 60 s no longer outranks an active one.
- A tool failure reported as an interrupt (`is_interrupt`) sets the session idle at once instead of thinking.
- Subagent events keep their session alive, so a turn working through subagents is not mistaken for an interrupted one.

### Changed
- `--idle-ms` defaults to 60000 (was 90000) and applies per session.

## 0.2.1

### Changed
- Shorter README; details moved to docs/INSTALL.md, docs/HARDWARE.md, docs/STATES.md, docs/ART.md.
- Animated explainer (docs/promo) rendered from the real sprites, with narration (ElevenLabs, `eleven_v4`) and burned-in captions:
  MP4 for sharing, GIF as the README hero. `scripts/make-voice.sh` regenerates an offline Piper narration as a fallback.
- One app: Clawdbox.app is the menu bar item and hosts the daemon as a supervised child, replacing the wrapper
  bundle plus Clawdbar.app pair. Quit stops the daemon until next login; Restart Daemon restarts the child.
- App icon rendered from the sprite; installers re-register the bundle so Finder and Spotlight pick it up.
- Installer builds the app before the login agent and no longer prints a stream of "offline" checks.

## 0.2.0

### Security
- Hook events now arrive over a `0600` Unix domain socket instead of a loopback TCP port, so no other local
  process can capture prompts or tool inputs by binding the port first. The TCP port serves only the previewer
  and status; `--tcp-events` restores TCP hook delivery for Claude Code's native `http` hooks.
- Every request must carry a loopback `Host` (defeats DNS rebinding); the previewer sends CSP and `nosniff`.
- Auto-update follows release tags instead of `main` (`--no-auto-update` to skip it), installs dependencies with `--ignore-scripts`,
  builds into a staging directory and rolls back on failure. The Python dependency is pinned.
- Clawdbar resolves the checkout from its own launchd plist, never from the daemon's response.
- Hook installer keeps the settings file's mode, protects and later removes its backup, refuses concurrent edits.
- Installer: `main()` wrapper, no silent `npm install` fallback, only adopts a cwd that is the official checkout,
  kills by exact path. Actions pinned by SHA; releases ship `SHA256SUMS`.

### Fixed
- Bridge restart backoff was bypassed; `fatal` bridge errors no longer look like a closed display.
- Device reconnect: a failed first write drops the link; serial transport no longer leaks a descriptor.
- `install-launchd` forwards every daemon flag; numeric flags validated once; friendlier errors for
  `show`, `ble-scan`, `discover` and unknown options.
- Bridge: bounded reconnects, stale state changes skipped, clean shutdown, larger stdin limit.
- Update check compares against the newest release tag by ancestry, so local commits don't show as "behind".

## 0.1.0

### Added
- Clawd sprites for thirteen states, posed after the Claude Code sticker set, with per-state GIFs in `docs/`.
- `--ble` transport for the newer TimeBox-Evo-audio via a Python bridge on divoom-protocol (stream, upload and
  experimental slots modes); Bluetooth Classic transport for the original Evo (`--mac`, `--serial`).
- Flashes (wave, done, error, heart), `ultrathink` rainbow thinking, and long-idle coffee/headphones stages.
- `install-hooks`, `install-launchd` (via a Bluetooth-declaring app bundle), `diag`, `scan`, `ble-scan`, `send`.
- Clawdbar, a Swift menu bar app showing connection and current state.
- Browser previewer with LED gamma.
- `clawdbox update`, an optional six-hourly auto-update agent, update detection in the daemon and menu bar, and a
  tag-triggered release workflow that publishes Clawdbar.app and the npm tarball.

### Security
- `/event` requires `application/json` and a JSON object; cross-origin POSTs are refused; bodies over 1 MB get 413.
- Hook installer validates and quotes the daemon URL, writes settings atomically, touches only its own entries.
