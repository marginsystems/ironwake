#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
bash tools/setup.sh
E="${IRONWAKE_ENV:-/tmp/ironwake-env}"
"$E/cad/bin/python" tools/cad/spec.py
"$E/cad/bin/python" tools/cad/export.py
"$E/cad/bin/python" tools/cad/poses.py
mkdir -p shots/cad
"$E/bpy/bin/python" tools/cad/preview.py -- shots/cad "$@" 2>&1 | grep -E 'triangles|Error|error|Traceback|line ' || true
"$E/bpy/bin/python" tools/cad/sheet.py shots/cad/sheet.jpg shots/cad/{front,face,side,back,stride,crouch}.jpg
"$E/bpy/bin/python" tools/cad/sheet.py shots/cad/close.jpg shots/cad/{head,knee,torso}.jpg
