#!/usr/bin/env bash
# Builds the mech from its specification: solids, mass, atlas, Cycles occlusion, paint and GLB, then audits clearances.
set -euo pipefail
cd "$(dirname "$0")/../.."
bash tools/setup.sh
E="${IRONWAKE_ENV:-/tmp/ironwake-env}"
CAD="$E/cad/bin/python"
BPY="$E/bpy/bin/python"
"$CAD" tools/cad/spec.py
"$CAD" tools/cad/export.py > /tmp/export.log || { cat /tmp/export.log; exit 1; }
tail -n 1 /tmp/export.log
grep -v 'invalid 0' /tmp/export.log | grep invalid || true
"$CAD" tools/cad/spec.py > /dev/null
"$CAD" tools/cad/poses.py
if [ -z "${NOAUDIT:-}" ]; then "$CAD" tools/cad/audit.py > tools/cad/cache/audit.log 2>&1 & AUDIT=$!; fi
"$BPY" tools/cad/unwrap.py "${ATLAS:-4096}"
"$BPY" tools/cad/occlusion.py "${SAMPLES:-24}" 2>&1 | grep -E 'occlusion|Error|Traceback|line ' || true
test -f tools/cad/cache/ao.npz
"$BPY" tools/cad/paint.py
"$BPY" tools/cad/glb.py
if [ -n "${AUDIT:-}" ]; then wait "$AUDIT" || { cat tools/cad/cache/audit.log; exit 1; }; cat tools/cad/cache/audit.log; fi
