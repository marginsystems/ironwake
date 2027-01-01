"""Builds every part, writes STEP solids, per-material STL tessellations and mass properties."""
import importlib, json, math, os, struct, sys, time, warnings
warnings.filterwarnings('ignore')
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from build123d import Compound, export_step
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
from OCP.TopAbs import TopAbs_REVERSED
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Plane
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps

sys.path.insert(0, str(Path(__file__).parent))
ROOT = Path(__file__).resolve().parents[2]
KIT = os.environ.get('IRONWAKE_KIT') == '1'
CACHE = ROOT / ('tools/cad/cache/kit' if KIT else 'tools/cad/cache')
MAN = json.loads((ROOT / ('cad/kit.json' if KIT else 'cad/manifest.json')).read_text())
PARTS = 'kitparts' if KIT else 'parts'


def tess(s, lin, ang):
    BRepMesh_IncrementalMesh(s.wrapped, lin, False, ang, True)
    out, curved = [], []
    for f in s.faces():
        loc = TopLoc_Location()
        t = BRep_Tool.Triangulation_s(f.wrapped, loc)
        if t is None:
            continue
        tr = loc.Transformation()
        v = np.array([[q.X(), q.Y(), q.Z()] for q in (t.Node(i).Transformed(tr) for i in range(1, t.NbNodes() + 1))])
        i = np.array([t.Triangle(k).Get() for k in range(1, t.NbTriangles() + 1)]) - 1
        if f.wrapped.Orientation() == TopAbs_REVERSED:
            i = i[:, ::-1]
        tri = v[i]
        out.append(tri)
        bent = False
        if len(tri) > 2 and BRepAdaptor_Surface(f.wrapped).GetType() != GeomAbs_Plane:
            n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            a = np.linalg.norm(n, axis=1)
            n = n[a > a.max() * 0.02] / a[a > a.max() * 0.02, None]
            mean = n.mean(0)
            mean /= max(np.linalg.norm(mean), 1e-9)
            bent = bool((n @ mean).min() < 0.9995)
        curved.append(np.full(len(i), bent))
    if not out:
        return np.zeros((0, 3, 3)), np.zeros(0, bool)
    return np.concatenate(out), np.concatenate(curved)


def write_stl(path, tris, curved):
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    rec = np.zeros(len(tris), dtype=[('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')])
    rec['n'], rec['v'], rec['a'] = n, tris, curved.astype('<u2')
    with open(path, 'wb') as f:
        f.write(b'\0' * 80 + struct.pack('<I', len(tris)) + rec.tobytes())


def props(s):
    g = GProp_GProps()
    BRepGProp.VolumeProperties_s(s.wrapped, g)
    c = g.CentreOfMass()
    m = g.MatrixOfInertia()
    I = np.array([m.Value(i, i) for i in (1, 2, 3)])
    # CAD mm -> machine m
    return g.Mass() * 1e-9, np.array([c.X(), c.Z(), -c.Y()]) / 1000, np.array([I[0], I[2], I[1]]) * 1e-15


def build(name):
    parts = importlib.import_module(PARTS)
    t0 = time.time()
    part = parts.make(name)
    d = CACHE / name
    d.mkdir(parents=True, exist_ok=True)
    groups, bad = {}, 0
    total, mom, items = 0.0, np.zeros(3), []
    for mat, s, tag in part.items:
        if not s.is_valid:
            bad += 1
        bb = s.bounding_box()
        size = max(bb.size.X, bb.size.Y, bb.size.Z)
        lin, ang = (max(4.0, size * 0.003), 0.3) if tag != 'detail' else (max(6.0, size * 0.02), 0.7)
        if tag == 'hose':
            lin, ang = 15.0, 0.6
        elif size < 700 and tag != 'detail':
            ang = 0.42
        groups.setdefault(mat, []).append(tess(s, lin, ang))
        spec = MAN['materials']['glow' if mat.startswith('glow') else mat]
        vol, c, I = props(s)
        k = spec['density'] * spec['fill']
        total += vol * k
        mom += c * vol * k
        items.append((vol * k, c, I * k))
    centre = mom / max(total, 1e-9)
    inertia = np.zeros(3)
    for m, c, I in items:
        r = c - centre
        inertia += I + m * np.array([r[1] ** 2 + r[2] ** 2, r[0] ** 2 + r[2] ** 2, r[0] ** 2 + r[1] ** 2])
    files, count = {}, 0
    for old in d.glob('*.stl'):
        old.unlink()
    for mat, g in groups.items():
        tris = np.concatenate([q[0] for q in g])
        write_stl(d / f'{mat}.stl', tris, np.concatenate([q[1] for q in g]))
        files[mat] = len(tris)
        count += len(tris)
    kids = []
    for mat in groups:
        comp = Compound([s for m, s, tag in part.items if m == mat and tag != 'detail'] or [s for m, s, _ in part.items if m == mat])
        comp.label = mat
        kids.append(comp)
    export_step(Compound(children=kids, label=name), str(CACHE / f'{name}.step'))
    info = dict(name=name, solids=len(part.items), invalid=bad, triangles=count, materials=files,
                mass=dict(kg=round(total), centre=[round(float(v), 3) for v in centre], inertia=[round(float(v)) for v in inertia]))
    (d / 'part.json').write_text(json.dumps(info))
    print(f'{name:16s} {len(part.items):4d} solids {count:7d} tris {total / 1000:8.1f} t invalid {bad} {time.time() - t0:5.1f}s', flush=True)
    return info


if __name__ == '__main__':
    parts = importlib.import_module(PARTS)
    names = [a for a in sys.argv[1:] if not a.startswith('-')] or parts.names()
    CACHE.mkdir(parents=True, exist_ok=True)
    with Pool(8) as p:
        infos = p.map(build, names, chunksize=1)
    print('total triangles (unique)', sum(i['triangles'] for i in infos))
    if len(names) == len(parts.names()):
        (ROOT / ('cad/kit-mass.json' if KIT else 'cad/mass.json')).write_text(json.dumps({i['name']: i['mass'] for i in infos}, indent=1) + '\n')
