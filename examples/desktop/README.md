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

## Build it yourself

The app on the site is not signed with a certificate of Microsoft, so Windows warns about it. Instead of trusting the file, you can read the code and build the same app. It needs Node.js 22 or newer, pnpm, Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
git clone https://github.com/mykold/zerno
cd zerno
pnpm install
cd examples/desktop
pnpm tauri build --no-bundle
```

The app is `src-tauri/target/release/zerno`, with `.exe` on Windows. It does not update itself.

Its window still shows [zerno.mykold.xyz](https://zerno.mykold.xyz), and whoever serves a site decides what code it runs. To check that part too, run the site yourself with `pnpm dev` in [`zerno-web`](../web) and open it in a browser: your account and messages come from your other devices, through the same relay, which cannot read them.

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
| `models.rs` | `models`, the files for text from voice messages          |
| `update.rs` | Updates of the app itself                                 |
| `marks.rs`  | What was already done once, as empty files                |
| `error.rs`  | Errors as text for the page                               |

The site finds these commands in [`lib/desktop.ts`](../web/src/lib/desktop.ts), `capabilities/site.json` lists all that it may call.

## Release

```bash
pnpm bundle
```

Runs on Windows and needs Docker for the Linux build. Everything that goes to `/desktop/` on the site ends up in `release/`, signed with `%APPDATA%\zerno\update.key`. The version comes from the commit and the time. The running apps look for a new one every four hours.
