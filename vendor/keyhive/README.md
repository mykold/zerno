# Keyhive with faster loading

`zerno` runs [keyhive](https://github.com/inkandswitch/keyhive) `0.11.0` with a patch, [`faster.patch`](./faster.patch). It is not a fork with other behaviour: the checks, the format of the data and the API are the same. Only work that keyhive did again and again is done once.

## Why

Keyhive opens its archive and builds a cache of events on the main thread, so the app stands still meanwhile. Both grew quickly with documents, people and removed devices. With the archives that `compare.mjs` makes:

| Account | Opening | Cache of events |
| --- | --- | --- |
| 130 documents, 4 removed devices | 1.7 s → 0.8 s | 0.2 s → 0.1 s |
| 110 documents, 12 removed devices | 5.1 s → 2.9 s | 1.4 s → 0.3 s |

## What the patch changes

- **Weak keys** (`share_key.rs`). Decoding a public key did a multiplication on the curve to find out whether it is one of the few weak ones. There are five of them, so they are compared with a list.
- **Key proofs** (`keyhive.rs`). A person is added to every document with the same signed proof of their key, and its signature was checked in every document. A proof that was checked is remembered by its bytes.
- **Removed members** (`certificate.rs`). To tell a removed member why they were removed, keyhive looks for the ways their power took through the groups. It searched anew for every member and every delegation. The answers are now shared within one build of the cache.

## A new version of keyhive

Take the version that `@automerge/automerge-repo-keyhive` pins.

1. **Try it without the patch.** Set the new version in the `catalog` of `pnpm-workspace.yaml` and remove the keyhive line from `overrides` there. Put `"catalog:"` instead of the `file:` path in the four `package.json` that have it (`git grep keyhive-0.11.0-faster`), and run `pnpm install`. If the release is about as fast as our build in step 4, delete this folder and stop here.
2. **Move the patch.** In a clone of keyhive (on Windows with `-c core.autocrlf=false`) check out the commit of the release and run `git apply --3way faster.patch`. Each of the three parts works without the others, so drop a part that upstream has done or rewritten. Then run keyhive's own tests: `cargo test -p keyhive_crypto -p keyhive_core`.
3. **Build it.** Save the result with `git diff > faster.patch`, put the new commit and version into `build.sh`, and run `vendor/keyhive/build.sh <empty folder>`. If the name of the `.tgz` changed, change it in the same places. Then run `pnpm install`.
4. **Compare it with the release.** Both builds open the same archive and must give the same events for everyone, and each must open what the other saved:

   ```bash
   npm pack @keyhive/keyhive@<version>   # in an empty folder, then unpack it
   node vendor/keyhive/compare.mjs <unpacked>/package/dist packages/core/node_modules/@keyhive/keyhive/dist
   ```

5. **Try the app** with an account that an older build made, and remove a device.

The build needs Git Bash or another shell and Rust; keyhive's `rust-toolchain.toml` picks the version. Besides that, in the `PATH`:

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.128 --locked
cargo install --git https://github.com/alexjg/wasm-bodge --tag v0.5.0 --locked
```

and `wasm-opt` (from [binaryen](https://github.com/WebAssembly/binaryen/releases)) and `esbuild`. `wasm-bindgen-cli` has to be the version in keyhive's `Cargo.lock`. A build takes a few minutes, and its bytes differ a little each time.
