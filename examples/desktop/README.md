# `zerno-desktop`

[`zerno-web`](../web) as an app for Windows, built with [Tauri](https://tauri.app).

The window shows [zerno.mykold.xyz](https://zerno.mykold.xyz), so it gets every new build of the site by itself and starts offline like in a browser. The app adds what a browser cannot do:

- closed, it stays next to the clock and goes on telling about messages
- starts with Windows, without a window
- updates itself while its window is closed

Its data is separate from the browser, so an account has to be linked to it like to any new device.

## Development

Needs Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
pnpm dev
```

`ZERNO_URL=http://localhost:5173` shows a local build of the site instead. A debug build keeps its own data.

## Release

Raise `version` in `package.json`, then:

```bash
pnpm bundle
```

It signs the installer with `~/.tauri/zerno.key` and writes everything that goes to `/desktop/` on the site into `release/`. The running apps look there every four hours.
