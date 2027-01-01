"""Prepares every part for the bake: drops faces sealed inside other solids of the same part,
computes normals and lays all parts out in one atlas. Writes cache/layout.npz."""
import json, math, sys, time
from pathlib import Path
import bpy  # noqa: F401  (loads mathutils)
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parent))
from meshlib import ROOT, CACHE, KIT, MANIFEST, read_part, face_normals, weld, corner_normals, charts, pack, hard_edges

MAN = json.loads(MANIFEST.read_text())
SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 4096
PAD = 6

names = []
for l in MAN['links']:
    if l['shape'] not in names:
        names.append(l['shape'])
for r in MAN['rams']:
    for k in range(r['stages'] + 1):
        q = f"{r['shape']}_{'barrel' if k == 0 else 'rod' if k == r['stages'] else f'stage{k}'}"
        if q not in names:
            names.append(q)
for b in MAN['bars']:
    if b['shape'] not in names:
        names.append(b['shape'])

names += MAN.get('foes', [])

MATS = [m for m in MAN['materials'] if m != 'glow'] + ['glow_' + g for g in MAN['glows']]

rng = np.random.default_rng(3)
k = 24
i = np.arange(k) + 0.5
z = (i / k) * 0.95 + 0.05
r = np.sqrt(1 - z * z)
ph = i * 2.39996
HEMI = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)


def visible(V, idx):
    """False for triangles from which no ray escapes the part."""
    tree = BVHTree.FromPolygons([tuple(v) for v in V], [tuple(map(int, f)) for f in idx], epsilon=0.0)
    t = V[idx]
    n, area = face_normals(t)
    out = np.ones(len(idx), bool)
    samples = np.array([[1 / 3, 1 / 3, 1 / 3], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8], [0.48, 0.48, 0.04], [0.48, 0.04, 0.48], [0.04, 0.48, 0.48]])
    g = np.array([(a, b) for a in range(7) for b in range(7 - a)], float) / 6 * 0.94 + 0.02
    dense = np.r_[samples[:1], np.c_[g, 1 - g.sum(1)]]
    for j in range(len(idx)):
        nn = n[j]
        a = np.cross(nn, [0.3, 0.9, 0.3] if abs(nn[1]) < 0.9 else [1, 0, 0])
        a /= np.linalg.norm(a)
        b = np.cross(nn, a)
        dirs = [Vector(d) for d in HEMI @ np.stack([a, b, nn])]
        seen = False
        for s in (dense if area[j] > 0.15 else samples if area[j] > 0.01 else samples[:4]):
            o = Vector(s @ t[j] + nn * 0.004)
            for d in dirs:
                if tree.ray_cast(o, d, 30.0)[0] is None:
                    seen = True
                    break
            if seen:
                break
        out[j] = seen
    return out


def weight(name):
    if KIT:
        return MAN.get('weights', {}).get(name, 0.6 if '_' in name else 1.0)
    if name in ('head', 'visor'):
        return 1.7
    if name in ('chest', 'doorL', 'doorR', 'pauldronL', 'pauldronR', 'iris'):
        return 1.15
    if name.startswith(('hand', 'finger', 'tip', 'thumb', 'fore', 'foot', 'toe')) and '_' not in name:
        return 1.15
    if '_' in name or name in ('fan', 'louver', 'pinion', 'coupler', 'elbowBar'):
        return 0.6
    return 1.0


parts, t0, dropped, total = [], time.time(), 0, 0
for name in names:
    t, bent, mat, mats = read_part(name)
    V, idx = weld(t, mat)
    _, area = face_normals(V[idx])
    ok = (idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2]) & (area > 1e-9)
    idx, bent, mat = idx[ok], bent[ok], mat[ok]
    N = corner_normals(V, idx, bent)
    convex, concave = hard_edges(V, idx, bent)
    gm = np.array([MATS.index(m) for m in mats])[mat]
    vis = visible(V, idx) if '_' not in name else np.ones(len(idx), bool)
    dropped += (~vis).sum()
    total += len(idx)
    idx, N, gm = idx[vis], N[vis], gm[vis]
    c, d, uv = charts(V, idx)
    parts.append(dict(name=name, T=V[idx], N=N, M=gm, C=c, D=d, UV=uv, convex=convex, concave=concave, w=weight(name)))
print(f'{dropped} of {total} sealed triangles dropped in {time.time() - t0:.0f}s', flush=True)

# chart boxes
boxes, owner = [], []
for pi, p in enumerate(parts):
    nc = p['C'].max() + 1
    lo, hi = np.full((nc, 2), 1e9), np.full((nc, 2), -1e9)
    np.minimum.at(lo, p['C'], p['UV'].min(1))
    np.maximum.at(hi, p['C'], p['UV'].max(1))
    p['lo'], p['first'] = lo, len(boxes)
    ext = (hi - lo) * p['w']
    boxes += list(ext)
boxes = np.array(boxes)
area = (boxes[:, 0] * boxes[:, 1]).sum()
density = math.sqrt(SIZE * SIZE * 0.7 / area)
for _ in range(12):
    px = np.maximum(np.ceil(boxes * density).astype(int), 3)
    pos, used = pack(px, SIZE, PAD)
    if used <= SIZE and used > SIZE * 0.93:
        break
    density *= math.sqrt(SIZE * 0.97 / used) if used > SIZE or _ < 8 else 0.98
    if used <= SIZE and _ >= 8:
        break
while used > SIZE:
    density *= 0.97
    px = np.maximum(np.ceil(boxes * density).astype(int), 3)
    pos, used = pack(px, SIZE, PAD)
print(f'{len(boxes)} charts, {density:.1f} texels per metre, {used} of {SIZE} rows', flush=True)

out = {k: [] for k in ('T', 'N', 'M', 'UV', 'D', 'P', 'CH', 'S')}
for pi, p in enumerate(parts):
    s = density * p['w']
    uv = (p['UV'] - p['lo'][p['C']][:, None]) * s + pos[p['first'] + p['C']][:, None]
    n = len(uv)
    for k, v in (('T', p['T']), ('N', p['N']), ('M', p['M']), ('UV', uv), ('D', p['D']), ('P', np.full(n, pi)), ('CH', p['first'] + p['C']), ('S', np.full(n, s))):
        out[k].append(v)
out = {k: np.concatenate(v) for k, v in out.items()}
for k in ('convex', 'concave'):
    out[k] = np.concatenate([p[k] for p in parts])
    out[k + 'P'] = np.concatenate([np.full(len(p[k]), i) for i, p in enumerate(parts)])
np.savez(CACHE / 'layout.npz', size=SIZE, density=density, **out)
(CACHE / 'layout.json').write_text(json.dumps(dict(names=names, mats=MATS)))
