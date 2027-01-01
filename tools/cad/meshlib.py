"""Triangle processing for the mech bake: welding, hard-surface normals, charts and packing.
Everything here is in the machine frame (metres, Y up)."""
import json, math, os
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

ROOT = Path(__file__).resolve().parents[2]
# IRONWAKE_KIT=1 points the same pipeline at the flight and weapon kit of the playable mode
KIT = os.environ.get('IRONWAKE_KIT') == '1'
CACHE = ROOT / ('tools/cad/cache/kit' if KIT else 'tools/cad/cache')
MANIFEST = ROOT / ('cad/kit.json' if KIT else 'cad/manifest.json')


def read_part(name):
    info = json.loads((CACHE / name / 'part.json').read_text())
    tris, bent, mat = [], [], []
    mats = list(info['materials'])
    for i, m in enumerate(mats):
        raw = np.fromfile(CACHE / name / f'{m}.stl', dtype=[('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')], offset=84)
        v = raw['v'].astype(np.float64) * 0.001
        tris.append(np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1))
        bent.append(raw['a'] > 0)
        mat.append(np.full(len(v), i))
    return np.concatenate(tris), np.concatenate(bent), np.concatenate(mat), mats


def face_normals(t):
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    a = np.linalg.norm(n, axis=1)
    return n / np.maximum(a, 1e-15)[:, None], a / 2


def weld(t, mat):
    flat = t.reshape(-1, 3)
    key = np.c_[np.round(flat / 0.0004).astype(np.int64), np.repeat(mat, 3)]
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return flat[first], inv.reshape(-1, 3)


def edges(idx):
    """Pairs of faces sharing an edge: (f, g, k), where k holds the two vertices of each shared edge."""
    e = np.concatenate([idx[:, [0, 1]], idx[:, [1, 2]], idx[:, [2, 0]]])
    f = np.tile(np.arange(len(idx)), 3)
    k = np.sort(e, 1)
    key = k[:, 0].astype(np.int64) * (idx.max() + 1) + k[:, 1]
    o = np.argsort(key, kind='stable')
    key, f, k = key[o], f[o], k[o]
    same = key[1:] == key[:-1]
    return f[:-1][same], f[1:][same], k[:-1][same]


def components(n, a, b):
    g = coo_matrix((np.ones(len(a)), (a, b)), shape=(n, n))
    return connected_components(g, directed=False)[1]


def corner_normals(V, idx, bent):
    t = V[idx]
    n, area = face_normals(t)
    f, g, _ = edges(idx)
    cosang = (n[f] * n[g]).sum(1)
    both, one = bent[f] & bent[g], bent[f] ^ bent[g]
    c = lambda d: math.cos(math.radians(d))
    small = np.maximum(area[f], area[g]) < 0.06
    ok = np.where(both, cosang > c(45), np.where(one, cosang > c(14), (cosang > c(1.5)) | ((cosang > c(31)) & small)))
    grp = components(len(idx), f[ok], g[ok])
    key = idx.reshape(-1).astype(np.int64) * (grp.max() + 1) + np.repeat(grp, 3)
    _, inv = np.unique(key, return_inverse=True)
    # weight by corner angle and area so that large faces dominate
    w = np.zeros((len(idx), 3))
    for i in range(3):
        a, b = t[:, (i + 1) % 3] - t[:, i], t[:, (i + 2) % 3] - t[:, i]
        a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-12)
        b /= np.maximum(np.linalg.norm(b, axis=1, keepdims=True), 1e-12)
        w[:, i] = np.arccos(np.clip((a * b).sum(1), -1, 1)) * np.sqrt(area + 1e-8)
    acc = np.zeros((inv.max() + 1, 3))
    np.add.at(acc, inv, (n[:, None] * w[..., None]).reshape(-1, 3))
    out = acc[inv].reshape(-1, 3, 3)
    return out / np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-12)


def hard_edges(V, idx, bent, deg=24):
    """Sample points along convex and concave creases."""
    t = V[idx]
    n, _ = face_normals(t)
    f, g, k = edges(idx)
    cosang = (n[f] * n[g]).sum(1)
    keep = (cosang < math.cos(math.radians(deg))) & ~(bent[f] & bent[g] & (cosang > 0.6))
    f, g, k = f[keep], g[keep], k[keep]
    cen = t.mean(1)
    convex = ((cen[g] - cen[f]) * n[f]).sum(1) < 0
    a, b = V[k[:, 0]], V[k[:, 1]]
    L = np.linalg.norm(b - a, axis=1)
    cnt = np.maximum(1, np.ceil(L / 0.015).astype(int))
    rep = np.repeat(np.arange(len(L)), cnt)
    start = np.repeat(np.cumsum(cnt) - cnt, cnt)
    u = (np.arange(len(rep)) - start + 0.5) / cnt[rep]
    p = a[rep] + (b[rep] - a[rep]) * u[:, None]
    return p[convex[rep]], p[~convex[rep]]


# projection frames: (u axis, v axis) for each dominant direction; u x v points outward
FRAMES = [((0, 0, -1), (0, 1, 0)), ((0, 0, 1), (0, 1, 0)), ((1, 0, 0), (0, 0, -1)), ((1, 0, 0), (0, 0, 1)), ((1, 0, 0), (0, 1, 0)), ((-1, 0, 0), (0, 1, 0))]
FU = np.array([f[0] for f in FRAMES], float)
FV = np.array([f[1] for f in FRAMES], float)


def charts(V, idx):
    n, _ = face_normals(V[idx])
    ax = np.abs(n).argmax(1)
    d = ax * 2 + (n[np.arange(len(n)), ax] < 0)
    f, g, _ = edges(idx)
    ok = d[f] == d[g]
    c = components(len(idx), f[ok], g[ok])
    t = V[idx]
    uv = np.stack([(t * FU[d][:, None]).sum(-1), (t * FV[d][:, None]).sum(-1)], -1)
    return c, d, uv


def pack(sizes, width, pad):
    """Skyline bottom-left packing of integer (w, h) boxes. Returns positions and used height.
    A box wider than the atlas reports a height beyond it, so the caller packs again at a lower density."""
    order = np.argsort(-(sizes[:, 1] * 10000 + sizes[:, 0]))
    step = 4
    cols = width // step
    sky = np.zeros(cols, int)
    pos = np.zeros((len(sizes), 2), int)
    for i in order:
        w, h = sizes[i] + pad
        cw = int(math.ceil(w / step))
        if cw > cols:
            return pos, int(max(width * 1.5, h))
        win = np.lib.stride_tricks.sliding_window_view(sky, cw).max(1)
        x = int(win.argmin())
        y = win[x]
        sky[x:x + cw] = y + h
        pos[i] = (x * step + pad // 2, y + pad // 2)
    return pos, int(sky.max())
