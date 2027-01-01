"""Screens the flight kit for parts that run into the mech or each other through the transformation.

Surfaces are sampled from the tessellations of the kit and from public/mech/mech.glb.
For every pair that must not touch, the smallest distance between samples is recorded over the
whole transformation. That distance can exceed the true gap by up to about the sample spacing,
so this catches gross interference and is no proof of clearance. Writes cad/kit-audit.json.
"""
import json, struct, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).parent))
import kitspec as ks

ROOT = ks.ROOT
CACHE = ROOT / 'tools/cad/cache/kit'
STEP = 0.12
GATE = 0.015  # smallest sampled gap accepted; nested telescoping stages run closer than the mech clearance


def glb(path):
    b = Path(path).read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    g, blob = json.loads(b[20:20 + n]), b[28 + n:]

    def acc(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        dt = np.dtype({5126: '<f4', 5123: '<u2', 5125: '<u4'}[a['componentType']])
        k = {'VEC3': 3, 'SCALAR': 1}[a['type']]
        return np.ndarray((a['count'], k), dt, blob, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', dt.itemsize * k), dt.itemsize))
    return {m['name']: acc(m['primitives'][0]['attributes']['POSITION']).astype(float)[acc(m['primitives'][0]['indices']).reshape(-1, 3).astype(int)] for m in g['meshes']}


def stl(name, skip=()):
    info = json.loads((CACHE / name / 'part.json').read_text())
    out = []
    for m in info['materials']:
        if m in skip:
            continue
        v = np.fromfile(CACHE / name / f'{m}.stl', dtype=[('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')], offset=84)['v'].astype(float) * 0.001
        out.append(np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1))
    return np.concatenate(out)


def cloud(T, seed=1):
    rng = np.random.default_rng(seed)
    area = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / 2
    n = np.minimum(np.ceil(area / STEP ** 2 + rng.random(len(T)) * 0.5).astype(int), 4000)
    idx = np.repeat(np.arange(len(T)), n)
    w = rng.dirichlet([1, 1, 1], len(idx))
    P = np.r_[np.einsum('ij,ijk->ik', w, T[idx]), T[:, 0]]
    _, keep = np.unique(np.round(P / (STEP * 0.7)).astype(int), axis=0, return_index=True)
    return P[keep]


BODY = ['chest', 'head', 'pelvis', 'pauldronL', 'pauldronR', 'stackL', 'stackR', 'fanL', 'fanR']
LEGS = [n + s for s in 'LR' for n in ('thigh', 'shin', 'foot', 'toe', 'tasset')]
ARMS = [n + s for s in 'LR' for n in ('arm', 'fore', 'hand')]


def pairs():
    out = []
    for k in ('wingL', 'wingR', 'outerL', 'outerR', 'boom', 'prow', 'finL', 'finR'):
        out += [(k, b) for b in BODY + LEGS]
    out += [('wingL', 'wingR'), ('outerL', 'outerR'), ('outerL', 'wingR'), ('outerR', 'wingL'), ('outerL', 'pack'), ('outerR', 'pack'),
            ('outerL', 'prow'), ('outerR', 'prow'), ('outerL', 'boom'), ('outerR', 'boom'), ('finL', 'wingL'), ('finR', 'wingR'),
            ('finL', 'outerL'), ('finR', 'outerR'), ('prow', 'pack'), ('boom', 'pack'), ('prow', 'boom'), ('wingL', 'boom'), ('wingR', 'boom')]
    for s in 'LR':
        out += [('nozzle' + s, n + s) for n in ('shin', 'foot', 'toe', 'thigh')]
        out += [('shroud' + s, n + s) for n in ('shin', 'foot', 'toe', 'thigh')]
        out += [('pod' + s, n + s) for n in ('foot', 'toe', 'thigh')]
        out += [('pod' + s, 'pack'), ('nozzle' + s, 'pod' + s), ('shroud' + s, 'pod' + s), ('pod' + s, 'fore' + s)]
    out += [('podL', 'podR'), ('shroudL', 'shroudR')]
    for g in ('gun', 'slide', 'rotor'):
        out += [(g, b) for b in ['chest', 'pauldronR', 'armR', 'handR', 'thighR', 'shinR', 'tassetR', 'podR', 'shroudR', 'wingR', 'outerR', 'pack']]
    out += [('slide', 'foreR'), ('slide', 'gun'), ('rotor', 'slide')]
    return out


def run(samples=25, verbose=True):
    mech = glb(ROOT / 'public/mech/mech.glb')
    shape = {l['name']: l['shape'] for l in ks.MECH['links']}
    shape.update({n: l['shape'] for n, l in ks.links.items()})
    todo = pairs()
    need = {shape[n] for pr in todo for n in pr}
    C = {s: cloud(mech[s] if s in mech else stl(s)) for s in need}
    trees = {s: cKDTree(c) for s, c in C.items()}
    box = {s: (c.min(0), c.max(0)) for s, c in C.items()}
    res = {f'{a} / {b}': dict(minGap=1.0, at=None) for a, b in todo}
    for u in np.linspace(0, 1, samples):
        pose, ch, _ = ks.morph(u)
        ch = dict(ch, recoil=float(u > 0.5), spin=u * 3)
        F = {o.replace('kit:', ''): (R, t) for _, o, R, t in ks.assemble(pose, ch)}
        for a, b in todo:
            (Ra, ta), (Rb, tb) = F[a], F[b]
            sa, sb = shape[a], shape[b]
            if len(C[sa]) > len(C[sb]):
                sa, sb, Ra, Rb, ta, tb = sb, sa, Rb, Ra, tb, ta
            P = (C[sa] @ Ra.T + ta - tb) @ Rb
            lo, hi = box[sb]
            key = f'{a} / {b}'
            lim = res[key]['minGap']
            P = P[((P > lo - lim) & (P < hi + lim)).all(1)]
            if not len(P):
                continue
            d, _ = trees[sb].query(P, distance_upper_bound=lim)
            i = d.argmin()
            if d[i] < lim:
                res[key] = dict(minGap=round(float(d[i]), 3), at=round(float(u), 2), where=[round(float(v), 2) for v in P[i]], frame=sb)
    return res, samples * len(todo)


if __name__ == '__main__':
    res, n = run()
    for k, v in sorted(res.items(), key=lambda kv: kv[1]['minGap']):
        if v['minGap'] < 0.3:
            print(f"{k:24s} {v['minGap']:.3f} at {v['at']} {v.get('where')} in {v.get('frame')}")
    (ROOT / 'cad/kit-audit.json').write_text(json.dumps(dict(checks=n, spacing=STEP, method='distance between surface samples; gaps above 1 m are reported as 1',
                                                            pairs=res), indent=1) + '\n')
    print(n, 'checks')
    short = [k for k, v in res.items() if v['minGap'] <= GATE]
    if short:
        sys.exit(f"{len(short)} pairs at or below {GATE} m: {', '.join(short)}")
