#!/usr/bin/env bash
# Bakes the light of the city. Run again after any change to the city, its fires or the sky.
set -euo pipefail
cd "$(dirname "$0")/../.."
bash tools/setup.sh
PY="${IRONWAKE_ENV:-/tmp/ironwake-env}/bpy/bin/python"
node tools/bake/export.ts
"$PY" tools/bake/bake.py "${1:-96}" > tools/bake/cache/bake.log 2>&1 || { tail -n 30 tools/bake/cache/bake.log; exit 1; }
grep -E '^ *[0-9.]+ ' tools/bake/cache/bake.log
"$PY" tools/bake/encode.py
