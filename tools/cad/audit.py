"""Checks that the moving parts of the mech clear each other.

1. Planar preflight of both four-bar linkages with check_linkage.py.
2. Exact boolean intersections and minimum distances between STEP solids over the travel of
   each mechanism. Pins, shafts and clevis ears that are meant to mate are listed as allowed.
Writes cad/audit.json.
"""
import json, sys, time, warnings
from multiprocessing import Pool
from pathlib import Path
import numpy as np

warnings.filterwarnings('ignore')
sys.path.insert(0, str(Path(__file__).parent))
from kin import assembly, rx
from check_linkage import check

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/cad/cache'
MAN = json.loads((ROOT / 'cad/manifest.json').read_text())
L = {l['name']: l for l in MAN['links']}


def preflight():
    out = {}
    for name, link, k in (('knee', 'shinL', 1.0), ('elbow', 'foreL', 0.72)):
        g = MAN[name]
        l = L[link]
        bar = next(b for b in MAN['bars'] if b['b'] == link)
        spec = dict(start=g['P'], lengths=[g['l1'], g['l2']], branch=g['branch'],
                    targets=[rx(np.array(g['S']), a).tolist() for a in np.linspace(l['lo'], l['hi'], 23)],
                    link_radius=bar['radius'] * 1.25, min_gap=MAN['clearance'], steps=8, obstacles=[])
        # The coupler runs in its own plane. The only body crossing that plane is the rocker's pivot shaft.
        res = check(spec)
        shaft = 0.11 * k
        from check_linkage import point_distance
        gap = min(point_distance(g['P'], q, t) - bar['radius'] * 1.25 - shaft for q, t in zip(res['target_knees'], spec['targets']))
        assert gap > MAN['clearance'], f'{name}: coupler hits the pivot shaft'
        out[name] = dict(samples=res['samples'], couplerToPivotShaft=round(gap, 4))
    return out


_cache = {}


def solids(name):
    """STEP solids of a part, without the pins and ears that mate by design."""
    if name not in _cache:
        import parts
        from build123d import import_step
        shape = import_step(str(CACHE / f'{name}.step'))
        tags = {}
        for mat, s, tag in parts.make(name).items:
            if tag != 'detail':
                tags.setdefault(mat, []).append(tag)
        res = []
        for child in shape.children:
            ts = tags.get(child.label, [])
            ss = list(child.solids())
            for i, s in enumerate(ss):
                tag = ts[i] if len(ts) == len(ss) else 'shell'
                if tag in ('mount', 'hose'):
                    continue
                bb = s.bounding_box()
                res.append((s, np.array([bb.min.X, bb.min.Y, bb.min.Z]), np.array([bb.max.X, bb.max.Y, bb.max.Z]), child.label))
        _cache[name] = res
    return _cache[name]


def placed(name, R, t):
    from kit import moved, TO_CAD
    out = []
    Rc, tc = TO_CAD @ R @ TO_CAD.T, TO_CAD @ t * 1000
    for s, lo, hi, mat in solids(name):
        c = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]) @ Rc.T + tc
        out.append((s, c.min(0), c.max(0), mat))
    return lambda i: moved(out[i][0], R, t), out


def measure(A, B, reach=150.0):
    from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
    from OCP.BRepExtrema import BRepExtrema_DistShapeShape
    from OCP.BRepGProp import BRepGProp
    from OCP.GProp import GProp_GProps
    (fa, a), (fb, b) = A, B
    if not a or not b:
        return reach / 1000, 0.0, ''
    blo, bhi = np.array([q[1] for q in b]), np.array([q[2] for q in b])
    gap, vol, who = reach, 0.0, ''
    for i, (_, lo, hi, ma) in enumerate(a):
        sep = np.maximum(np.maximum(blo - hi, lo - bhi), 0).max(1)
        for j in np.nonzero(sep < min(gap, reach) + 1e-6)[0]:
            if sep[j] > gap and sep[j] > 0:
                continue
            sa, sb = fa(i).wrapped, fb(j).wrapped
            d = BRepExtrema_DistShapeShape(sa, sb)
            if not d.IsDone():
                continue
            dist = d.Value()
            if dist < gap:
                gap, who = dist, f'{ma}#{i}/{b[j][3]}#{j}'
            if dist < 1e-3:
                c = BRepAlgoAPI_Common(sa, sb)
                if c.IsDone():
                    g = GProp_GProps()
                    BRepGProp.VolumeProperties_s(c.Shape(), g)
                    vol += abs(g.Mass()) * 1e-9
    return gap / 1000, vol, who


def cases():
    out = []

    def sweep(label, joint, pairs, n=9, extra=None, lo=None, hi=None):
        l = L.get(joint)
        lo = l['lo'] if lo is None else lo
        hi = l['hi'] if hi is None else hi
        for v in np.linspace(lo, hi, n):
            out.append((label, {**(extra or {}), joint: float(v)}, pairs))

    for s in 'LR':
        sweep(f'knee{s} linkage', 'shin' + s, [(f'coupler{s}o', 'thigh' + s), (f'coupler{s}o', 'rocker' + s), (f'knee{s}o', 'thigh' + s),
                                                (f'knee{s}o', 'shin' + s), (f'knee{s}o', f'knee{s}i'), ('rocker' + s, 'thigh' + s), ('rocker' + s, 'shin' + s), ('thigh' + s, 'shin' + s)])
        sweep(f'elbow{s} linkage', 'fore' + s, [(f'elbowBar{s}o', 'arm' + s), (f'elbowBar{s}o', 'elbow' + s), ('triceps' + s, 'arm' + s),
                                                 ('triceps' + s, 'fore' + s), ('elbow' + s, 'arm' + s), ('elbow' + s, 'fore' + s), ('arm' + s, 'fore' + s)])
        sweep(f'ankle{s}', 'ankle' + s, [(f'calf{s}o', 'shin' + s), (f'calf{s}o', 'foot' + s), ('shin' + s, 'foot' + s)], 7)
        sweep(f'toe{s}', 'toe' + s, [(f'toeRam{s}o', 'foot' + s), (f'toeRam{s}o', 'toe' + s), ('foot' + s, 'toe' + s)], 6)
        sweep(f'door{s}', 'doors', [('door' + s, 'chest'), ('door' + s, 'iris')], 5, lo=0, hi=1)
        sweep(f'stack{s}', 'stacks', [('stack' + s, 'chest')], 4, lo=0, hi=1)
        sweep(f'fan{s}', 'fans', [('fan' + s, 'chest')], 3, lo=0, hi=1)
        sweep(f'grip{s}', 'grip' + s, [(f'finger{s}0', f'finger{s}1'), (f'tip{s}0', f'tip{s}1'), (f'tip{s}1', 'hand' + s)], 5, lo=0, hi=1)
    sweep('torso', 'chest', [('backL', 'chest'), ('backL', 'waist'), ('gutL', 'chest'), ('gutL', 'waist'), ('backR', 'chest'), ('gutR', 'waist')], 7)
    sweep('torso lean', 'lean', [('backL', 'chest'), ('gutR', 'chest'), ('gutL', 'waist')], 3, dict(chest=0.55))
    sweep('visor', 'visor', [('visor', 'head')], 5, lo=0, hi=1)
    sweep('iris', 'iris', [('iris', 'chest')], 3, lo=0, hi=1)
    return out


def run(case):
    label, pose, pairs = case
    pieces = {}
    for shape, owner, R, t in assembly(MAN, pose):
        pieces.setdefault(owner, []).append((shape, R, t))
    res = []
    for a, b in pairs:
        worst = (1.0, 0.0, '')
        for sa, Ra, ta in pieces[a]:
            for sb, Rb, tb in pieces[b]:
                g, v, w = measure(placed(sa, Ra, ta), placed(sb, Rb, tb))
                worst = (min(worst[0], g), worst[1] + v, f'{sa}:{w}' if g <= worst[0] else worst[2])
        res.append((label, f'{a} / {b}', pose, *worst))
    return res


if __name__ == '__main__':
    t0 = time.time()
    report = dict(preflight=preflight(), clearance=MAN['clearance'],
                  allowed='pins, shafts, clevis ears and hoses (tags mount and hose); small trim is left out of the STEP files')
    print(report['preflight'], flush=True)
    only = sys.argv[1] if len(sys.argv) > 1 else ''
    todo = [c for c in cases() if only in c[0]]
    with Pool(8) as p:
        rows = [r for rs in p.imap(run, todo, chunksize=3) for r in rs]
    summary = {}
    for label, pair, pose, gap, vol, who in rows:
        k = f'{label}: {pair}'
        e = summary.setdefault(k, dict(poses=0, minGap=9, overlap=0, pose=None, where='', vpose=None, vwhere=''))
        e['poses'] += 1
        if gap < e['minGap']:
            e.update(minGap=round(gap, 4), pose={a: round(b, 3) for a, b in pose.items()}, where=who)
        if vol > e['overlap']:
            e.update(overlap=round(vol, 6), vpose={a: round(b, 3) for a, b in pose.items()}, vwhere=who)
    for k, e in summary.items():
        print(f"{'HIT ' if e['overlap'] > 1e-5 else 'ok  '}{k:48s} gap {e['minGap']:.3f} {e['pose']} {e['where']} overlap {e['overlap']:.5f} m3 {e['vpose']} {e['vwhere']}")
    report.update(checks=len(rows), pairs=summary)
    (ROOT / 'cad/audit.json').write_text(json.dumps(report, indent=1) + '\n')
    print(f'{len(rows)} checks in {time.time() - t0:.0f}s')
