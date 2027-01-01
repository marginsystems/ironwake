#!/usr/bin/env bash
# Prepares the Python tools: one environment for Blender and image work, one for CAD.
set -euo pipefail
ENV="${IRONWAKE_ENV:-/tmp/ironwake-env}"
if [ -f "$ENV/ready" ]; then exit 0; fi
mkdir -p "$ENV"
UV="$(command -v uv || echo "$HOME/.local/bin/uv")"
if [ ! -x "$UV" ]; then
  curl -LsSf https://astral.sh/uv/install.sh -o /tmp/uv.sh && sh /tmp/uv.sh >/dev/null 2>&1
  UV="$HOME/.local/bin/uv"
fi
if [ "$(uname)" = "Linux" ] && command -v apt-get >/dev/null; then
  sudo apt-get install -y -qq libxi6 libxkbcommon0 libsm6 libice6 libxxf86vm1 libxfixes3 libxrender1 libgl1 libegl1 libgomp1 libglu1-mesa >/dev/null 2>&1 || true
fi
"$UV" venv -q --allow-existing --python 3.11 "$ENV/bpy" &
"$UV" venv -q --allow-existing --python 3.11 "$ENV/cad" &
wait
"$UV" pip install -q --python "$ENV/bpy/bin/python" 'bpy==4.5.*' 'numpy<2' scipy pillow numba &
A=$!
"$UV" pip install -q --python "$ENV/cad/bin/python" 'build123d==0.10.0' 'ocp_gordon==0.1.17' scipy pillow &
B=$!
wait $A
wait $B
"$ENV/bpy/bin/python" -c "import bpy; print('Blender', bpy.app.version_string)"
"$ENV/cad/bin/python" -c "import build123d; print('build123d', build123d.__version__)"
touch "$ENV/ready"
