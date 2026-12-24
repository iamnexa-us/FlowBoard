# FlowBoard — premium Trello-style Kanban · one-line installer + `flowboard` CLI

[![version](https://img.shields.io/badge/version-261224a--pub1-766b90)](https://github.com/iamnexa-us/FlowBoard)
[![platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux-informational?logo=apple&logoColor=white)](https://github.com/iamnexa-us/FlowBoard)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![GitHub repo](https://img.shields.io/badge/github-FlowBoard-181717?logo=github&logoColor=white)](https://github.com/iamnexa-us/FlowBoard)

**English** | [Português](README.pt-BR.md)

A project board you will actually enjoy opening. **FlowBoard** is a premium Kanban app in the
Trello tradition: a sidebar of projects, each a board with **To Do → In Progress → Done**,
drag-and-drop cards, priorities, due dates, search, live progress and a dark/light mode —
as a calm, professional SaaS-style interface. No account, no cloud, no tracking: everything
lives in your browser.

One line installs it (and updates it later — run it as many times as you like):

```bash
curl -fsSL https://raw.githubusercontent.com/iamnexa-us/FlowBoard/main/install.sh | bash
```

No `sudo`. Works on macOS and Linux. Then: `flowboard start` → open
<http://127.0.0.1:4174>.

| Dark | Light |
|---|---|
| ![Dark](screenshots/01-board-dark.png) | ![Light](screenshots/03-board-light.png) |

## Why you want this

- **Projects as boards.** Create as many as you need (name, icon, colour); each keeps its
  own three columns and its own progress. Switch from the sidebar in one click.
- **Cards that carry the context.** Priority labels (Low / Medium / High / Urgent), a due
  date that turns red when overdue, a description, and a colour bar that tells the priority
  at a glance. Done tasks are struck through and never nag you as "overdue".
- **Move work the way you think.** Drag cards between columns and reorder them by dragging;
  or use the ← → buttons on each card, or the arrow keys — the same moves, three ways.
- **Three realistic sample projects** on first run, so the board shows itself before you
  type anything. Delete them whenever you like.
- **Find anything in one keystroke.** `/` focuses the search; every column filters live and
  shows how many of its cards match.
- **Dark, light, or follow the system** — persisted, with a smooth transition.
- **Never lose a click.** Deleting a task, clearing finished tasks or deleting a board all
  come with **Undo**. Your data is saved to `localStorage` after every change and survives
  a refresh; export/import a JSON backup.
- **Zero dependencies, zero build, zero network after install.** Plain JavaScript (ES
  modules) and CSS. The installer doesn't need Node on your machine: it uses your Node if
  you have one (≥ v16) and otherwise downloads the **official Node** build (SHA-256 checked
  against nodejs.org's own `SHASUMS256.txt`) inside the app's folder.
- **Honest verdicts, always.** The installer and the CLI never report a silent success, and
  an idempotent installer never downloads twice.

## flowboard

```
flowboard                                    # status (active / port / persist) + this help
flowboard start [port] [persist-on|persist-off] [force]
flowboard stop                               # stops FlowBoard and turns persist off
flowboard persist-on | persist-off           # autostart only — starts/stops nothing
flowboard update                             # checks and updates when needed (idempotent)
flowboard uninstall | remove | purge         # removes everything
```

`start` rules (port defaults to `4174`, or the last one you used):

| Situation | What happens |
|---|---|
| Already running on the **same port** | Nothing is restarted — only what you asked for is adjusted |
| Running on **another port** | That instance is stopped; only the one on the requested port remains |
| Port in use by **another app** | Names the process (name, pid, owner, command), does **not** start, and keeps your current instance running |
| `force` | Takes down whatever holds the port (ours or not) and starts there |
| `persist-on` / `persist-off` | Whether it comes back after a reboot — default `off`. Without the flag, an already persistent instance stays persistent |

`stop` also does `persist-off`. Stopped + `persist-on` → it comes up by itself on the next
boot. Exit codes: `0` ok · `1` error · `2` invalid usage · `3` port busy. Messages follow
your system language (Portuguese or English); `FLOWBOARD_LANG=pt|en` overrides.

## What the installer decides (all honest, all logged)

| Machine state | Action |
|---|---|
| No FlowBoard | **INSTALL** |
| Older than the repository | **UPGRADE** — restarted on the same port if it was running, persistence preserved |
| Files missing or damaged | **REINSTALL** same version |
| Repository older than installed | **ROLLBACK** — only with an explicit `FLOWBOARD_VERSION` pin |
| Already current and healthy | **SKIP** — audits, downloads nothing |

The final line is always `VEREDITO: OK` (`rc=0`) or `VEREDITO: OK com ressalvas` (`rc=1`).

## Where things live (all yours, no sudo)

| | |
|---|---|
| App | `~/tools/flowboard` |
| CLI | `~/.local/bin/flowboard` (put on your `PATH` once, idempotently) |
| State & logs | `~/.config/flowboard/` |
| Autostart | macOS: LaunchAgent `ai.iamnexa.flowboard` · Linux: `systemd --user` unit (falls back to `cron @reboot`; your other cron lines are preserved) |

## Variables (sandbox / testing)

None is needed for normal use. `FLOWBOARD_INSTALL_ROOT` relocates everything under another
"home" (sandbox), `FLOWBOARD_VERSION` pins a version, `FLOWBOARD_SOURCE_DIR` installs from a
local checkout, `FLOWBOARD_REF` / `FLOWBOARD_RAW_BASE` / `FLOWBOARD_TARBALL_URL` point
elsewhere, `FLOWBOARD_NODE` forces a Node binary, `FLOWBOARD_FORCE_BUNDLED=1` forces the
portable Node, `FLOWBOARD_SKIP_RESTART=1` keeps the old build running after an upgrade,
`FLOWBOARD_NO_PATH=1` leaves shell files alone, `FLOWBOARD_HOST=0.0.0.0` exposes the app on
the network.

## From the source

```bash
git clone https://github.com/iamnexa-us/FlowBoard && cd FlowBoard
npm start                      # zero-dependency static server → http://localhost:4174
npm test                       # 17 unit tests: boards, moves, due dates, search, hydrate, undo
node tests/e2e/e2e.mjs         # 71 end-to-end checks in a real Chrome (headless)
node tests/e2e/e2e.mjs --headed  # same, in a visible window you can watch
```

Any static server works (`python3 -m http.server 4174`); opening `index.html` via `file://`
does not, because browsers block ES modules on that protocol. The E2E driver talks to Chrome
over the DevTools Protocol with no dependencies, uses trusted mouse/keyboard/drag events, and
writes a screenshot after each step to `screenshots/`. Requires Google Chrome
(`CHROME=/path/to/chrome` to override).

## Keyboard

| Key | Action |
|---|---|
| `/` | Focus the search · `Esc` clears it |
| `N` | New task (in the quick-add or the dialog) |
| `←` / `→` | Move the focused card to the previous / next column |
| `Enter` / `Space` | Open the focused card |
| `Esc` | Close dialog, quick-add or menu |

## Security

Downloads come only from this repository and from nodejs.org, with SHA-256 verification
whenever a digest is published. See [SECURITY.md](SECURITY.md).

## License

**MIT** — Author: **Diké**, in partnership with **Marco**.

Issues and PRs are welcome! 💙

---

Our content is made by a family with much love, people like you. Visit
https://iamnexa.us/
