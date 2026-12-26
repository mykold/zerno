# `zerno-desktop`

[`zerno-web`](../web) as an app for Windows and Linux, built with [Tauri](https://tauri.app).

The window shows [zerno.mykold.xyz](https://zerno.mykold.xyz), so it gets every new build of the site by itself and starts offline like in a browser. The app adds what a browser cannot do:

- closed, it stays in the tray and still shows notifications; the menu there mutes them, opens the settings and looks for a new version
- opens at login, without a window
- keeps everything in one SQLite file, `zerno.db`, instead of the database of the browser
- updates itself while its window is closed

It is a new device for an account, so it has to be linked like any other.

| System  | Where `zerno.db` is                 |
| ------- | ----------------------------------- |
| Windows | `%LOCALAPPDATA%\xyz.mykold.zerno`   |
| Linux   | `~/.local/share/xyz.mykold.zerno`   |

## Development

Needs Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
pnpm dev
```

`ZERNO_URL=http://localhost:5173` shows a local build of the site instead. A debug build keeps its own data.

Rust is needed only for that list, everything else is the site. Each file has one job:

| File        | What it does                                              |
| ----------- | --------------------------------------------------------- |
| `main.rs`   | Starts the app                                            |
| `window.rs` | The window with the site: hiding, links, telling the page |
| `tray.rs`   | The icon next to the clock and its menu, opening at login |
| `toast.rs`  | Notifications of the system                               |
| `store.rs`  | `zerno.db`                                                |
| `update.rs` | Updates of the app itself                                 |
| `marks.rs`  | What was already done once, as empty files                |
| `error.rs`  | Errors as text for the page                               |

The site finds these commands in [`lib/desktop.ts`](../web/src/lib/desktop.ts), `capabilities/site.json` lists all that it may call.

## Release

```bash
pnpm bundle
```

Runs on Windows and needs Docker for the Linux build. Everything that goes to `/desktop/` on the site ends up in `release/`, signed with `%APPDATA%\zerno\update.key`. The version comes from the commit and the time. The running apps look for a new one every four hours.
