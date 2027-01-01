#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash ../setup.sh
PY="${IRONWAKE_ENV:-/tmp/ironwake-env}/bpy/bin/python"
"$PY" fetch.py
"$PY" sky.py
"$PY" pack.py "$@"
du -sh ../../public/world ../../public/mech
