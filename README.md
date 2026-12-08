# Claudes

A desktop terminal for running several **Claude Code** accounts side by side. Each account has its own login, session history, settings and plugins, and you can switch between them with one keystroke.

![Claudes with three accounts open](docs/screenshot.png)

If you have one Claude subscription for personal projects, another for your company and a third for a client, Claude Code normally makes you log out and back in to switch. Claudes keeps all of them signed in together, each in its own isolated profile.

## Features

- **Multiple accounts, signed in together.** Every account runs in its own Claude Code profile with a separate login, history, settings and plugins.
- **Explorer-style sidebar.** Sessions are grouped under the account they belong to, and each account shows whether it's signed in. A wrong account is flagged in red.
- **Asks for a folder first.** A new session opens a folder picker that starts at the last folder you used with that account.
- **Editor-style tabs and a status bar.** The status bar shows the account, folder and session state: ready, working, waiting or exited.
- **"Waiting for you" alerts.** When Claude finishes in a background session, its tab blinks and you get a desktop notification.
- **Per-account plugins.** You can see what each account has installed and install or remove plugins for one account only.
- **Command palette** (`Ctrl+Shift+P`) for every action.
- **12 color themes** in a VS Code-style picker with live preview (`Ctrl+K Ctrl+T`): Dark Modern, Dark+, One Dark Pro, Tokyo Night, Dracula, Monokai, Nord, GitHub Dark, Solarized Dark, Light Modern, GitHub Light and Solarized Light.
- **Session restore.** Reopen yesterday's sessions and continue each conversation with `claude --continue`.
- **`claudes` CLI.** The same accounts are available from any terminal.

| Theme picker | Light theme |
|---|---|
| ![Theme picker](docs/theme-picker.png) | ![GitHub Light theme](docs/light.png) |

## How it works

Claude Code reads its login, settings, history and plugins from a config directory. That's `~/.claude` by default, or whatever folder the `CLAUDE_CONFIG_DIR` environment variable points to. Claudes gives each account its own directory:

```
~/.claude-profiles/
├── accounts.json      # your accounts: id, label, email, color
├── personal/          # CLAUDE_CONFIG_DIR for "personal": login, history, plugins
├── work/
└── client/
```

Each session is your normal login shell running `claude`, with `CLAUDE_CONFIG_DIR` set to that account's folder. Claudes never sees or stores your credentials, because Claude Code handles sign-in itself. Your existing `~/.claude` is left untouched.

## Requirements

- Linux (tested on Ubuntu with GNOME)
- Node.js 20 or newer, with `npm`
- Claude Code installed: `npm install -g @anthropic-ai/claude-code`
- Build tools for the terminal engine: `sudo apt install -y build-essential python3`

## Install

```bash
git clone https://github.com/<your-username>/claudes.git
cd claudes
./install.sh
```

Then open **Claudes** from your app launcher, or run `claudes-app`.

The installer puts the app in `~/.local/share/claudes-app`, adds a launcher entry, and installs the `claudes` command to `~/.local/bin`.

To run straight from the repo instead:

```bash
npm install
npm start
```

## Setup

1. Open Claudes and click the pencil icon at the top of the sidebar, or run **Edit accounts.json** from the command palette.
2. List your accounts:

   ```json
   [
     { "id": "personal", "label": "Personal", "email": "me@gmail.com",   "color": "#3794ff" },
     { "id": "work",     "label": "Work",     "email": "me@company.com", "color": "#d7ba7d" }
   ]
   ```

   - `id` is the profile folder name. Changing it later starts a fresh, signed-out profile.
   - `email` is used to warn you if a profile is signed in as someone else.
   - Add as many accounts as you like. The first nine get `Ctrl+Shift+1…9`.
3. Start a session for each account and sign in once when Claude Code asks, or type `/login`. After that, every account stays signed in.

## Usage

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+1…9` | New session for account 1–9 (asks for a folder) |
| `Ctrl+Shift+T` | New session in the same folder and account |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous session |
| `Ctrl+Shift+W` | Close session |
| `Ctrl+Shift+P` | Command palette |
| `Ctrl+K` then `Ctrl+T` | Color theme picker |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copy / paste |
| Middle-click a tab | Close it |

### Plugins per account

Plugins live inside each account's profile, so installing one for **Work** doesn't add it to **Personal**. In the sidebar, expand **plugins** under an account to see what it has installed. Click **+** next to it to open a shell for that account, then run:

```bash
claude plugin marketplace add OWNER/REPO
claude plugin install NAME@MARKETPLACE
claude plugin uninstall NAME@MARKETPLACE
```

You can also use `/plugin` inside a Claude session.

### Command line

```bash
claudes                       # menu
claudes work                  # start Claude Code as "work"
claudes work --resume         # extra arguments go straight to claude
claudes shell personal        # shell where plain `claude` uses "personal"
claudes status                # which email each profile is signed in to
```

## Troubleshooting

**The app doesn't open.** Run it directly to see the error:

```bash
~/.local/share/claudes-app/node_modules/electron/dist/electron ~/.local/share/claudes-app --no-sandbox
```

If that file doesn't exist, the Electron download didn't finish. Run:

```bash
cd ~/.local/share/claudes-app && node node_modules/electron/install.js
```

**The install fails at `node-pty` / `node-gyp`.** Install the build tools (`sudo apt install -y build-essential python3`) and run `./install.sh` again. If `node-pty` still can't be built, Claudes falls back to `script(1)`. The terminal works, but it won't resize with the window.

**`claude: command not found` inside a session.** Sessions start your login shell, so Claude Code must be on the `PATH` set in your `~/.zshrc` or `~/.bashrc`. With nvm, make sure nvm is loaded there.

**A profile is signed in to the wrong account.** Open a session for it, run `/logout`, then `/login` with the right email.

## Uninstall

```bash
./uninstall.sh
```

This removes the app, launcher and CLI, but keeps `~/.claude-profiles`. Delete that folder to remove all sign-ins.

## Project structure

```
main.js       Electron main process: windows, terminals (node-pty), accounts
preload.js    Safe bridge between the window and the main process
index.html    Layout and styles
renderer.js   Sidebar, tabs, status bar, command palette, shortcuts
themes.js     Color themes (UI colors + 16-color terminal palettes)
bin/claudes   Command-line companion
install.sh    Linux installer   ·   uninstall.sh
```

Built with [Electron](https://www.electronjs.org/), [xterm.js](https://xtermjs.org/) and [node-pty](https://github.com/microsoft/node-pty).

## Disclaimer

Claudes is an independent project and is not affiliated with or endorsed by Anthropic. It only launches the official Claude Code CLI with separate config directories. Make sure your use of multiple accounts follows Anthropic's terms.

## License

[MIT](LICENSE)
