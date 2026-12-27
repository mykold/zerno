#!/bin/bash
# fetch-models.sh: the models for the text of voice messages, into `models` (about 140 MB).
# They are tinyasr, GPL-3.0. The site serves them at /models, so link the folder into `dist`
set -euo pipefail
cd "$(dirname "$0")"

COMMIT=39021c5372df3d311c9968583c60331e03ab097b
FROM="https://raw.githubusercontent.com/dkaraush/tinyasr/$COMMIT"
# The same as MODEL_VERSION in src/lib/speech/packs.ts
TO=models/tinyasr-1

mkdir -p "$TO"
get() {
  [ -s "$TO/$2" ] && return
  curl -fsSL -o "$TO/$2.part" "$FROM/$1"
  mv "$TO/$2.part" "$TO/$2"
}

# Without .gz in the names: some servers would unpack them on the way
for pack in en-ru-uk pl-cs-sk fr-de en-es-it-pt; do get "models/$pack.tzf.gz" "$pack"; done
get models/silero_vad.onnx.gz vad
get models/tinylid.bin.gz language
get web/tinyasr.wasm tinyasr.wasm
get web/tinyasr-relaxed.wasm tinyasr-relaxed.wasm
get LICENSE LICENSE.txt
echo "$FROM" > "$TO/SOURCE.txt"
wc -c "$TO"/*
