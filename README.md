<p align="center">
  <img src="docs/sprites/all-states.gif" alt="Clawd in every state" width="720">
</p>

<h1 align="center">clawdbox</h1>

<p align="center">
  A desk companion for <a href="https://claude.com/claude-code">Claude Code</a>.<br>
  Clawd lives on a 16×16 Divoom LED panel and acts out whatever Claude is doing.
</p>

<p align="center">
  <a href="https://github.com/edmerrett/clawdbox/actions/workflows/ci.yml"><img src="https://github.com/edmerrett/clawdbox/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/edmerrett/clawdbox/actions/workflows/codeql.yml"><img src="https://github.com/edmerrett/clawdbox/actions/workflows/codeql.yml/badge.svg" alt="CodeQL"></a>
  <a href="https://github.com/edmerrett/clawdbox/releases"><img src="https://img.shields.io/github/v/release/edmerrett/clawdbox" alt="release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT"></a>
</p>

---

Claude reads a file, Clawd puts on a detective hat. Claude edits code, Clawd types on a tiny laptop. Claude runs a
command, Clawd skateboards. Claude needs you, Clawd holds up a question mark. Leave it alone for ten minutes and
Clawd makes a coffee. Say thanks and you get a heart.

## The thirteen states

| | | | |
|:-:|:-:|:-:|:-:|
| ![idle](docs/sprites/idle.gif) | ![thinking](docs/sprites/thinking.gif) | ![ultrathink](docs/sprites/ultrathink.gif) | ![reading](docs/sprites/reading.gif) |
| **idle**<br><sub>waiting for you</sub> | **thinking**<br><sub>between tool calls</sub> | **ultrathink**<br><sub>you asked it to</sub> | **reading**<br><sub>Read, Grep, web</sub> |
| ![writing](docs/sprites/writing.gif) | ![running](docs/sprites/running.gif) | ![needs-you](docs/sprites/needs-you.gif) | ![wave](docs/sprites/wave.gif) |
| **writing**<br><sub>Edit, Write</sub> | **running**<br><sub>Bash</sub> | **needs-you**<br><sub>permission or a question</sub> | **wave**<br><sub>a new session</sub> |
| ![done](docs/sprites/done.gif) | ![error](docs/sprites/error.gif) | ![heart](docs/sprites/heart.gif) | ![coffee](docs/sprites/coffee.gif) |
| **done**<br><sub>a long turn finished</sub> | **error**<br><sub>a tool failed</sub> | **heart**<br><sub>you said thanks</sub> | **coffee**<br><sub>idle 10 minutes</sub> |
| ![vibing](docs/sprites/vibing.gif) | | | |
| **vibing**<br><sub>idle 20 minutes</sub> | | | |

`wave`, `done`, `error` and `heart` are 3.5-second flashes, and with several sessions open the most urgent one
wins. The poses follow Anthropic's [Claude Code stickers](https://www.stickermule.com/uk/claudecode).
[Exactly what triggers each state →](docs/STATES.md)

## Install

You need a Mac, a **Divoom TimeBox Evo** paired in System Settings → Bluetooth, **Node 20+**, **Python 3.10+** and
the Xcode command line tools (`xcode-select --install`). From Terminal.app or iTerm2:

```bash
curl -fsSL https://raw.githubusercontent.com/edmerrett/clawdbox/main/install.sh | bash
```

The installer clones to `~/Tools/clawdbox`, installs the Claude Code hooks and builds `Clawdbox.app` (the menu bar
app, which also runs the daemon). It registers the app to start at login, turns on automatic updates, and waits
for Clawd to appear on the panel. macOS asks once whether Clawdbox may use Bluetooth: allow it. Before you run it:

- Turn off the **Divoom phone app's Bluetooth**, or the app keeps grabbing the box. It takes one controller at a time.
- Have the **original 2018 Evo**? Add `--mac XX:XX:XX:XX:XX:XX` (`| bash -s -- --mac …`). [Which one do I have? →](docs/HARDWARE.md)
- Prefer to read it first? `curl -fsSLO …/install.sh && less install.sh && bash install.sh`. Each release
  publishes a `SHA256SUMS` covering `install.sh`.

`uninstall.sh` removes everything it set up. [Step-by-step install, daemon flags and hooks →](docs/INSTALL.md)

## In the menu bar

<img src="docs/menu.gif" alt="The Clawdbox menu with Enable Themes on: the digital Divoom shows Clawd beside a Christmas tree, then reading and writing, then the switch turns off for the standard idle" width="300" align="right">

A little Clawd sits in the menu bar with the current state beside it:

| Menu bar | Meaning |
|---|---|
| `reading`, `writing`, … | connected; this is what the panel shows |
| `connecting…` (icon pulsing) | reaching the Divoom over Bluetooth, after start-up or a dropped link |
| `no panel` (icon dimmed) | still not connected after 45 s; the menu says why, and it keeps retrying |
| `updating…` | an update is installing; the menu shows its current step |
| `offline` | the daemon is not running (use Restart Daemon) |

Click it and the menu opens on a small **digital Divoom**: the same 16×16 sprites, playing whatever the real panel
shows, live. Below it are the connection, transport, sessions and version, then **Check for Updates…**,
**Open Previewer** (the same view in a browser at <http://127.0.0.1:7676>), **Force State** (hold any of the
thirteen until you release it), the **Enable Themes** switch, **Restart Daemon**, **Show Logs** and, when a release
is out, **Install Update…**.

<br clear="right">

### Themes

<img src="docs/sprites/christmas.gif" alt="Clawd in a Santa hat beside a twinkling Christmas tree, snow falling" width="128" align="right">

Flip the **Enable Themes** switch in the menu and seasonal art takes over the idle view, picked by the date on your
Mac's clock. The panel, the menu's digital Divoom and the previewer change at once; every other state is unchanged, and
so is when Clawd switches. Out of season (or with the switch off) you get the standard idle. The choice is remembered
across restarts and updates, and `clawdbox themes on` / `clawdbox themes off` does the same from Terminal. (The Claude
Code mod below always shows the standard idle.)

<br clear="right">

<img src="docs/sprites/themes/all-themes.gif" alt="The seasonal idle views: Christmas, Clawd lighting a New Year rocket that bursts into HNY, Valentine's hearts, an Easter egg hatching, a Diwali diya and sparkler, Chinese New Year lanterns and firecrackers, a Ramadan lantern, Eid bunting and a Halloween jack-o'-lantern" width="100%">

| Theme | When (built-in) | Clawd… |
| --- | --- | --- |
| Christmas | 1 - 26 December | in a Santa hat beside a twinkling tree, snow falling |
| Happy New Year | 31 December - 1 January | trots on in a party hat and lights a rocket; as it bursts he vanishes and a big HNY shimmers |
| Valentine's Day | 14 February | blushes; a heart pops out of him, grows, beats twice and bursts into hearts that float away |
| Easter | Good Friday - Easter Monday | in bunny ears; a painted egg rocks, cracks, its top flies off and a chick pops out to cheep |
| Diwali | the five days, Dhanteras to Bhai Dooj | with a sparkler beside a glowing diya, lights twinkling overhead |
| Holi | the bonfire night, the day of colours and the day after | covered in colour as clouds of powder burst on him, then shakes it off |
| Hanukkah | the eight nights, from the eve of 25 Kislev | under a menorah whose candles are lit one by one, a dreidel spinning |
| Birthday | the day you set | in a party hat by a cake under bunting; blows out the candles, and confetti bursts |
| Chinese New Year | New Year's Eve and the first week | under swaying red lanterns; a string of firecrackers bangs one by one and he winces at each |
| Ramadan | the month of Ramadan | under a crescent moon and stars, a lantern glowing |
| Eid | Eid al-Fitr (1-3 Shawwal), Eid al-Adha (10-13 Dhu al-Hijjah) | jumping for joy under swinging bunting and a crescent and star, confetti falling |
| Halloween | 25 - 31 October | in a witch's hat beside a jack-o'-lantern, a bat crossing the moon |

The dates that move are worked out, not listed, so the calendar is right every year without an update: Easter by the
Gregorian computus, Ramadan and Eid from the Umm al-Qura Islamic calendar built into Node, Chinese New Year, Diwali and
Holi from the moon and the Sun, Hanukkah from the Hebrew calendar built into Node (new moons to the minute, by Meeus's *Astronomical Algorithms*; tested against the published
dates). Every day runs midnight to
midnight, local time, and the daemon checks the clock every minute, so a theme arrives on its first day by itself.
`clawdbox themes calendar [year]` lists the dates.

**Pick the ones you celebrate.** Not everyone marks every one of these, so under the switch, **Choose Themes** lists
each theme with its next dates. Christmas, New Year, Valentine's Day, Halloween and your birthday start ticked; the
religious and cultural festivals (Easter, Diwali, Holi, Hanukkah, Chinese New Year, Ramadan and Eid) start unticked, so
tick the ones you keep. **Set Birthday…** at the bottom asks for your birthday (only the day and month are kept;
`clawdbox themes birthday 05-14` from Terminal); on the day, it beats any festival.
(`clawdbox themes list`, `clawdbox themes enable diwali` and `disable halloween` do the same from Terminal.) An
unticked theme is simply passed over: if another one overlaps it, that one shows, otherwise the standard idle does.
Only what you tick or untick is remembered, so a theme added in a later release starts the right way by itself.

**Your own dates, no update needed.** Put a `themes.json` beside the settings file
(`~/Library/Application Support/clawdbox/themes.json`) and it replaces the built-in calendar; the daemon picks up every
edit within a minute. The first entry that matches a day wins:

```json
{
  "calendar": [
    { "theme": "newyear", "from": "12-31", "to": "01-01" },
    { "theme": "christmas", "from": "12-01", "to": "12-26" },
    { "theme": "valentines", "on": "02-14" },
    { "theme": "easter", "easter": [-2, 1] },
    { "theme": "diwali", "diwali": [-2, 2] },
    { "theme": "chinesenewyear", "chineseNewYear": [-1, 6] },
    { "theme": "holi", "holi": [-1, 1] },
    { "theme": "hanukkah", "hanukkah": [-1, 7] },
    { "theme": "eid", "hijri": { "month": 10, "from": 1, "to": 3 } },
    { "theme": "ramadan", "hijri": { "month": 9 } },
    { "theme": "halloween", "from": "2027-10-30", "to": "2027-10-31" }
  ]
}
```

`from`/`to`/`on` take `MM-DD` (every year) or `YYYY-MM-DD` (that year only, handy if your community sights the moon a
day apart from Umm al-Qura); `easter`, `diwali`, `chineseNewYear`, `holi` and `hanukkah` are days from Easter Sunday, Diwali (Lakshmi Puja), the Lunar New Year's first day, Holi's day of colours and 25 Kislev; `hijri` is an Islamic month with optional days. An
entry that is not understood is skipped and logged, never the whole file. To see a theme out of season,
`clawdbox themes pin halloween`; `clawdbox themes auto` goes back to the calendar.

## In Claude Code

The digital Divoom can also sit **inside Claude Code**, in a pane on the right of the chat, as a
[Claude Code mod](mod/README.md). It needs no panel, daemon or Mac: Clawd acts out that session straight from
Claude Code's own events, in the terminal (fullscreen), the desktop app, VS Code and mobile. Install it from the
prompt of a terminal session:

```
/plugin install clawdbox --marketplace edmerrett/clawdbox
```

Answer `y` to add the marketplace, then pick a scope (user installs it for every session). `/clawdbox` opens the
pane and `/clawdbox close` hides it. [Other ways to install, and how the mod works →](mod/README.md)

## Updates

Releases install themselves. Every six hours a background updater looks for a new signed release. It installs it,
rebuilds what changed and restarts Clawdbox. When a release rebuilds the menu bar app, the running app relaunches
itself as the new build, so new menu items appear without quitting it. **Check for Updates…** does the same on demand, shows each step in the
menu, and ends with "Clawdbox updated to x.y.z", "Nothing to install", or the step that failed (the log is
`~/Library/Logs/clawdbox/update.log`).

Only tags signed with the release key in [`scripts/release-signers`](scripts/release-signers) are installed, so
push access to this repository is not enough to ship code to your Mac.

**Leave `~/Tools/clawdbox` to the updater.** Running `git pull` or switching branches in it gets ahead of what is
built and running. To hack on clawdbox, clone it somewhere else ([Contributing](CONTRIBUTING.md)).

## Troubleshooting

- **macOS asks for Bluetooth again after every update.** Clawdbox has no paid Apple signature, so by default each
  rebuild looks like a new app. Run `menubar/make-signing-cert.sh` once (the installer does this for new installs):
  it creates a local signing certificate that keeps the app's identity, and the permission, across updates.
- **"Clawdbox can run in the background" at every login.** Install 0.4.4 or later. If it keeps appearing, earlier
  installs left stale entries: run `sfltool resetbtm` and restart. Keep Clawdbox out of System Settings →
  General → Login Items → *Open at Login*, because its login agent already starts it.
- **Stuck on `connecting…` or `no panel`.** Make sure the box is on and nearby, and that the Divoom phone app is not
  connected to it. Then use **Restart Daemon**. Logs: **Show Logs**.
- **An update seems to do nothing.** Read the last lines of `~/Library/Logs/clawdbox/update.log`. If the menu shows
  a different version than you expect, use **Restart Daemon**. If the version is right but a menu item from the
  release notes is missing, the app is still the old build: use **Quit Clawdbox**, then open
  `~/Applications/Clawdbox.app` (0.5.1 and later relaunch themselves, so this should not happen again).

## How it works

```
Claude Code ──hook──▶ private socket ──▶ clawdbox daemon ──▶ Bluetooth ──▶ Divoom panel
                                         ├─ reducer    which state each session is in
                                         ├─ scheduler  hold ≥2 s, switch on a loop boundary, flashes jump the queue
                                         └─ display    stream Clawd's frames to the LEDs
                     Clawdbox.app ◀── 127.0.0.1:7676 ──┘   (menu bar, previewer; hosts and restarts the daemon)
```

Claude Code's [hooks](https://code.claude.com/docs/en/hooks) fire on every tool call, prompt, permission request
and stop. Each one hands a little JSON to the daemon's private Unix socket in the background and never waits. The
daemon works out what Clawd should be doing for each session, smooths the flicker of rapid tool calls, and streams
the right loop to the panel. It drives the newer Evo over Bluetooth LE through a small Python bridge, and the
original Evo over Bluetooth Classic. Clawdbox.app owns the Bluetooth permission and runs the daemon as its child.

## Make it yours

Every sprite is a few lines of ASCII in [`src/anim/clawd.ts`](src/anim/clawd.ts). Or draw your own in Aseprite or
Piskel and run `clawdbox build-anims`; any state you don't draw falls back to the built-in one. Themes live in
[`src/anim/themes.ts`](src/anim/themes.ts): a theme redraws any states it likes and Enable Themes lays it over the rest;
add it to the calendar in [`src/anim/calendar.ts`](src/anim/calendar.ts) (or your `themes.json`).
[Art guide and LED rules →](art/README.md)

## Security

Everything runs locally. Hook events, which include your prompt text, go over a Unix socket only your user can
open, and the daemon never logs or stores them. The HTTP port listens on 127.0.0.1 only and rejects browser
requests from other sites. Nothing runs as root or writes outside your home folder. Updates install only release
tags signed by the release key. The repository requires reviewed, CI-green pull requests on `main` and runs CodeQL
and Dependabot. [Full details →](SECURITY.md)

## More

- [Hardware and protocols](docs/HARDWARE.md): the two Evos, BLE modes, prior art, phone interference
- [The Claude Code mod](mod/README.md) · [States and triggers](docs/STATES.md) · [Install and daemon options](docs/INSTALL.md) · [Art](art/README.md)
- [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)
- The BLE protocol is [divoom-protocol](https://github.com/orionparrott/divoom-protocol)'s work; the Classic protocol follows
  [RomRider](https://github.com/RomRider/node-divoom-timebox-evo) and [hass-divoom](https://github.com/d03n3rfr1tz3/hass-divoom).

## Licence

MIT. Clawd is Anthropic's character, reproduced here for a desk toy; this project is not affiliated with Anthropic or Divoom.
