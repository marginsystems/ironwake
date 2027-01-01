#!/usr/bin/env bash
# Builds the flight and weapon kit and the drones of the playable mode with the same pipeline as the mech.
set -euo pipefail
cd "$(dirname "$0")/../.."
bash tools/setup.sh
E="${IRONWAKE_ENV:-/tmp/ironwake-env}"
CAD="$E/cad/bin/python"
BPY="$E/bpy/bin/python"
export IRONWAKE_KIT=1
"$CAD" tools/cad/kitspec.py
"$CAD" tools/cad/export.py > /tmp/kit-export.log || { cat /tmp/kit-export.log; exit 1; }
tail -n 1 /tmp/kit-export.log
grep -v 'invalid 0' /tmp/kit-export.log | grep invalid || true
"$CAD" tools/cad/kitaudit.py
"$BPY" tools/cad/unwrap.py "${ATLAS:-3072}"
"$BPY" tools/cad/occlusion.py "${SAMPLES:-24}" 2>&1 | grep -E 'occlusion|Error|Traceback|line ' || true
test -f tools/cad/cache/kit/ao.npz
"$BPY" tools/cad/paint.py
"$BPY" tools/cad/glb.py
