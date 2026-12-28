#!/bin/bash
# UPSTREAM(keyhive-speed): builds keyhive-0.11.0-faster.tgz, keyhive 0.11.0 with faster.patch. The patch
# changes no format and no check, only work that was done many times over. Git Bash, needs
# Rust with wasm32-unknown-unknown, wasm-bodge 0.5.0, wasm-bindgen-cli 0.2.128, wasm-opt and esbuild:
#   vendor/keyhive/build.sh <empty folder for the sources>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
git clone -q -c core.autocrlf=false https://github.com/inkandswitch/keyhive "$1"
cd "$1"
git checkout -q 527c0fedb70363c1dc9697afbfe9b3d21ec0e782
git apply "$here/faster.patch"

cd keyhive_wasm
wasm-bodge build --release-profile wasm-release --panic abort
# Only what the app and the harnesses load
rm -r dist/cjs dist/iife dist/wasm_bindgen/nodejs dist/wasm_bindgen/web/*.wasm*
rm dist/esm/{web,workerd}.js
sed -i "s#wasm_bindgen/web/keyhive_wasm_bg.wasm#keyhive.wasm#" dist/esm/node.js
node -e '
  const fs = require("fs")
  const { scripts, devDependencies, main, ...pkg } = JSON.parse(fs.readFileSync("package.json", "utf8"))
  const types = "./dist/index.d.ts"
  pkg.exports = {
    ".": { types, node: "./dist/esm/node.js", default: "./dist/esm/bundler.js" },
    "./slim": { types, default: "./dist/esm/slim.js" },
    "./wasm": "./dist/keyhive.wasm",
    "./wasm-base64": "./dist/esm/wasm-base64.js",
  }
  fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n")
'
npm pack --silent
mv keyhive-keyhive-0.11.0.tgz "$here/keyhive-0.11.0-faster.tgz"
