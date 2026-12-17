#!/usr/bin/env bash
# Installs read aloud: a Python environment and three voice models, in
# ~/.local/share/herdr-grill (about 1 GB; the download is about 780 MB).
# Safe to run again: it skips what is already there. Remove that folder to uninstall.
set -euo pipefail
umask 022
HERE=$(cd "$(dirname "$0")" && pwd)
DATA="$HOME/.local/share/herdr-grill"; MODELS="$DATA/models"; PYTHON="$DATA/venv/bin/python"
FROM="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models"

if [[ "$(uname)" == Darwin ]]; then tools="uv curl tar shasum"; else tools="uv curl tar bzip2 sha256sum pw-cat"; fi
for tool in $tools; do
  command -v "$tool" >/dev/null || { echo "Missing: $tool" >&2; missing=1; }
done
[[ -z "${missing:-}" ]] || { echo "Install those first (uv: https://docs.astral.sh/uv; pw-cat comes with PipeWire)." >&2; exit 1; }

mkdir -p "$MODELS"
work=$(mktemp -d "$DATA/download.XXXXXX"); trap 'rm -rf "$work"' EXIT

checksum() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

fetch() { # <file> <sha256>
  echo "Downloading $1"
  curl -fL --progress-bar --retry 3 -o "$work/$1" "$FROM/$1"
  [[ "$(checksum "$work/$1")" == "$2" ]] || { echo "Wrong checksum: $1" >&2; exit 1; }
}

model() { # <archive> <sha256> <folder in it> <name here> [extra file, its sha256]
  [[ -d "$MODELS/$4" ]] && { echo "Already here: $4"; return; }
  fetch "$1" "$2"
  tar -xjf "$work/$1" -C "$work" --no-same-owner
  if [[ -n "${5:-}" ]]; then fetch "$5" "$6"; mv "$work/$5" "$work/$3/"; fi
  mv "$work/$3" "$MODELS/$4" # last, so a half-finished download never looks installed
  rm -f "$work/$1"
}

[[ -x "$PYTHON" ]] || uv venv --quiet --python 3.12 "$DATA/venv"
uv pip install --quiet --python "$PYTHON" -r "$HERE/requirements.txt"

# sherpa-onnx 2 needs a dictionary that the Kokoro 0.19 archive doesn't have.
model kokoro-en-v0_19.tar.bz2 912804855a04745fa77a30be545b3f9a5d15c4d66db00b88cbcd4921df605ac7 \
  kokoro-en-v0_19 kokoro-en-v0_19 lexicon-en-us.txt 8b67ae549a465eee78f92ecb74644ad90c3c58ce65f19c68baf85878a10ef73a
model kokoro-multi-lang-v1_0.tar.bz2 60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4 \
  kokoro-multi-lang-v1_0 kokoro-multi-lang-v1_0
model sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2 82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427 \
  sherpa-onnx-supertonic-3-tts-int8-2026-05-11 supertonic-3

"$PYTHON" "$HERE/lexicon.py"
echo "Done. Press play in the Grill panel."
