# Installing, running and updating

## One command (macOS)

```bash
curl -fsSL https://raw.githubusercontent.com/edmerrett/clawdbox/main/install.sh | bash
```

That clones to `~/Tools/clawdbox`, installs the Node and Python dependencies, builds, installs the Claude Code
hooks, builds Clawdbox.app (the menu bar app, which also hosts the daemon), installs it as a login agent with a
six-hourly release updater, and then waits for Clawd to appear on the panel. Re-running it updates everything. Before you run it:

1. **Pair** the Timebox in System Settings → Bluetooth.
2. Turn the **phone's Bluetooth off**: the Divoom app reconnects to the box whenever it sees it, and the box accepts
   one controller at a time.
3. Run it from **Terminal.app or iTerm2**, which declare Bluetooth usage to macOS.

Original Evo (Bluetooth Classic, see [Which Evo?](HARDWARE.md))? Add `--mac XX:XX:XX:XX:XX:XX`. Pass flags to the
one-liner with `| bash -s -- --mac …`. Other flags: `--no-auto-update` (skip the six-hourly release updater),
`--no-hooks`, `--no-launchd`, `--no-menubar`, `--brightness N`, `--dir PATH`. `uninstall.sh` removes everything
the installer set up. Prefer to read before you run? `curl -fsSLO …/install.sh && less install.sh && bash install.sh`;
tagged releases publish a `SHA256SUMS` that covers `install.sh`.

### Step by step instead
```bash
git clone https://github.com/edmerrett/clawdbox && cd clawdbox
npm install && npm run build
python3 -m venv .venv && .venv/bin/pip install -r bridge/requirements.txt   # newer Evo (BLE) only
node dist/cli.js send writing --ble            # smoke test: Clawd types on the panel (original Evo: --mac XX:…)
node dist/cli.js daemon --ble -v               # run the daemon; previewer at http://127.0.0.1:7676
node dist/cli.js install-hooks                 # merge hooks into ~/.claude/settings.json (backs it up first)
menubar/make-signing-cert.sh                   # once per Mac: keeps the Bluetooth permission across updates
menubar/install.sh                             # build Clawdbox.app (menu bar + daemon host)
node dist/cli.js install-launchd --ble         # login agent + six-hourly release updater (--no-auto-update to skip)
```
`npm link` puts a `clawdbox` command on your PATH. No panel yet? `npm run dev` runs everything against a mock panel.

## Clawdbox.app

One app does three jobs. It sits in the menu bar, it hosts the node daemon as a child process (so the daemon
inherits its Bluetooth permission), and it restarts the daemon if it dies. The menu bar reads the current state when
the panel is connected. It reads `connecting…`, with a pulsing icon, while it reaches the panel after start-up or a
drop, and `no panel` (dimmed) once that has taken 45 s; the menu then shows the last error, and it keeps retrying.
It reads `offline` when the daemon is not running.

Click it and the menu opens on a small digital Divoom playing whatever the panel is showing, live. Below that are
the connection, transport, sessions and installed version, then Check for Updates…, Open Previewer, Force State,
Enable Themes, Restart Daemon, Show Logs and, when a newer release exists, Install Update…. A state picked under Force State is held
(ticked) whatever the hooks say, until you pick Release or the same state again. The Enable Themes switch swaps the standard idle view for
seasonal art picked by the date (Christmas, New Year, Valentine's, Easter, Ramadan, Eid, Halloween); the daemon
remembers it across restarts and updates (`clawdbox themes on|off` does the same from Terminal, and
`clawdbox themes calendar` lists the dates). Choose Themes, under it, ticks the themes you want (religious and
cultural festivals start unticked); unticked ones are skipped (`clawdbox themes list|enable|disable`). Quit stops the daemon too, until the
next login.

`~/Applications/Clawdbox.app/Contents/MacOS/Clawdbox --check` prints what the menu bar would show. Without the Xcode
command line tools the installer falls back to a plain wrapper bundle with no menu bar item.

**Signing.** macOS ties the Bluetooth permission to the app's code signature. `menubar/build.sh` signs with the
"Clawdbox Local Signing" certificate when your login keychain has one. `menubar/make-signing-cert.sh` creates it,
and the installer runs that for you. Otherwise the app is signed ad-hoc, which changes with every rebuild, so macOS
asks for Bluetooth again after each update. `CLAWDBOX_SIGN_IDENTITY` picks a different identity.

## Daemon options

```
--ble                     newer Evo over BLE via bridge/clawdbox_ble.py
--address UUID            BLE address from "clawdbox ble-scan" (default: scan and take the first Divoom/TimeBox)
--upload | --slots        BLE modes, see above (--select HEX for slots experiments)
--python PATH             interpreter for the bridge (default .venv/bin/python, else python3)
--mac XX:XX:XX:XX:XX:XX   original Evo over Bluetooth serial (--channel N to pin the RFCOMM channel)
--serial /dev/cu.NAME     original Evo via the OS serial device
--mock                    no panel; log what would have been sent
--anims DIR               animation directory (default art/anims)
--brightness 0-100        panel brightness, applied on every (re)connect; default 100
--hold-ms 2000            minimum time a state stays on screen
--idle-ms 60000           silence before a thinking/reading/writing session counts as interrupted and goes idle
--wait-ms 300000          the same for running and needs-you (a long command or an unanswered prompt)
--coffee-min 10           minutes idle before the coffee/headphones stages start (0 disables)
--flash-ms 3500           how long wave/done/error/heart stay up
--port 7676               TCP port for the previewer and status
--socket PATH             Unix socket for hook events (default ~/Library/Application Support/clawdbox/hook.sock)
--tcp-events              also accept hook POSTs on the TCP port (for Claude Code's http hooks; less private)
--no-update-check         don't look for newer release tags
-v                        log every event
```

Hook events: `POST /event` on the Unix socket (JSON object → 204). TCP, loopback only: `GET /state`, `GET /anims`,
`POST /show/<state>` (force until the next hook event; `?hold=1` until released), `POST /release`,
`POST /update-check` (check for a release now), `GET /` previewer. Every request needs a loopback `Host`; POSTs with a
foreign `Origin` are refused.

## Hooks

`install-hooks` registers an **async command hook** on every relevant event: a one-second `/usr/bin/curl` that
forwards the hook JSON to the daemon's `0600` Unix socket and always exits 0. Claude Code never waits for it, a
stopped daemon costs nothing, and no other local process can receive the payload. `install-hooks --http` uses
Claude Code's native `http` hook type over TCP instead (no shell, but Claude Code awaits it, reports a non-blocking
error per event while the daemon is down, and the port could be squatted; run the daemon with `--tcp-events`). See
[`hooks/claude-hooks.example.json`](../hooks/claude-hooks.example.json). `uninstall-hooks` removes exactly what was added.

Prompt text is only ever pattern-matched in memory (for "thanks" and "ultrathink"). It is not logged or stored.

## Updating

Updates install themselves: a launchd agent runs `scripts/update.sh` every six hours (log in
`~/Library/Logs/clawdbox/update.log`). It installs the newest release tag, never `main`, and only when the tag is
signed by a key in `scripts/release-signers` (see [SECURITY.md](../SECURITY.md)). It builds into a staging
directory and swaps that in only on success. A failed build restores the previous commit. It rebuilds Clawdbox.app
when the menu bar sources changed since the running build, then restarts Clawdbox. `--no-auto-update` (installer)
skips the agent.

In the menu bar, **Check for Updates…** asks now. When a release is available, **Install Now** runs the same update
and shows its current step in the menu (checking the signature, installing dependencies, building, rebuilding
Clawdbox.app, restarting). It ends with "Clawdbox updated to x.y.z", "Nothing to install", or "Update failed"
naming the step it stopped at.

From a terminal:

```bash
clawdbox update            # update to the newest release tag, rebuild, restart
clawdbox update --check    # exit 0 if a newer release exists, 1 if current
clawdbox update --force    # rebuild everything, even when already current
scripts/update.sh --main   # follow origin/main instead of release tags (not signature-checked)
```

The install checkout belongs to the updater. Don't `git pull` or switch branches in it: that moves the source ahead
of the build that is running. Work on clawdbox in a separate clone. The daemon itself only checks for releases
(one `git ls-remote` every six hours, `--no-update-check` to turn it off) and reports in `/state`. Tagged releases
(`v*`) are also published on GitHub with `Clawdbox.app` zipped, the npm tarball, a `SHA256SUMS` and build
provenance attestations.

## Linux
The daemon and the BLE bridge run on Linux (bleak uses BlueZ). There is no installer or menu bar app; follow the
step-by-step commands above, skip the launchd parts, and run `node dist/cli.js daemon --ble` under your own
supervisor. The hook socket defaults to `$XDG_RUNTIME_DIR/clawdbox/hook.sock`.
