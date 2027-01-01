"""Shared Blender helpers: import CAD tessellations and place them in a pose."""
import json, math
from pathlib import Path
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/cad/cache'
MAN = json.loads((ROOT / 'cad/manifest.json').read_text())
C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
GLOW = {'core': (0.2, 0.75, 1.0), 'eyes': (0.35, 0.85, 1.0), 'vents': (1.0, 0.4, 0.1), 'beacon': (1.0, 0.1, 0.05), 'lamps': (0.8, 0.9, 1.0)}


def reset(samples=32):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    return sc


def read_stl(path):
    raw = np.fromfile(path, dtype=[('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')], offset=84)
    return raw['v'].astype(np.float64) * 0.001, raw['a'] > 0


def load_part(name, material):
    """One mesh per part, in metres, origin on the pivot. Vertices are welded per material.
    Curved CAD faces shade smoothly; flat facets keep hard edges unless they form a faceted arc."""
    info = json.loads((CACHE / name / 'part.json').read_text())
    bm = bmesh.new()
    bent = bm.faces.layers.int.new('bent')
    mats = list(info['materials'])
    for i, m in enumerate(mats):
        tris, curved = read_stl(CACHE / name / f'{m}.stl')
        flat = tris.reshape(-1, 3)
        key = np.round(flat / 0.0005).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        vs = [bm.verts.new(v) for v in flat[first]]
        for (a, b, c), k in zip(inv.reshape(-1, 3), curved):
            if a == b or b == c or a == c:
                continue
            try:
                f = bm.faces.new((vs[a], vs[b], vs[c]))
            except ValueError:
                continue
            f.material_index = i
            f.smooth = True
            f[bent] = int(k)
    bm.normal_update()
    for e in bm.edges:
        if len(e.link_faces) != 2:
            e.smooth = False
            continue
        f, g = e.link_faces
        ang = e.calc_face_angle(0)
        if f[bent] and g[bent]:
            e.smooth = ang < math.radians(40)
        elif f[bent] or g[bent]:
            e.smooth = ang < math.radians(12)
        else:
            e.smooth = ang < math.radians(1.5) or (ang < math.radians(31) and max(f.calc_area(), g.calc_area()) < 0.06)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(material(m))
    return me


def flat_material(cache={}):
    def get(m):
        if m in cache:
            return cache[m]
        mat = bpy.data.materials.new(m)
        mat.use_nodes = True
        b = mat.node_tree.nodes['Principled BSDF']
        if m.startswith('glow_'):
            col = GLOW.get(m[5:], (0.2, 0.7, 1.0))
            b.inputs['Emission Color'].default_value = (*col, 1)
            b.inputs['Emission Strength'].default_value = 6
            b.inputs['Base Color'].default_value = (0, 0, 0, 1)
        else:
            s = MAN['materials'][m]
            b.inputs['Base Color'].default_value = (*s['color'], 1)
            b.inputs['Roughness'].default_value = s['rough']
            b.inputs['Metallic'].default_value = s['metal']
        cache[m] = mat
        return mat
    return get


def matrix(R, t):
    M = np.eye(4)
    M[:3, :3] = C @ np.array(R) @ C.T
    M[:3, 3] = C @ np.array(t)
    return Matrix(M.tolist())


def place(pose, meshes, offset=(0, 0, 0)):
    obs = []
    for q in pose:
        ob = bpy.data.objects.new(q['owner'], meshes[q['shape']])
        ob.matrix_world = Matrix.Translation(offset) @ matrix(q['R'], q['t'])
        bpy.context.scene.collection.objects.link(ob)
        obs.append(ob)
    return obs


def look(cam, eye, target):
    e, t = Vector(C @ np.array(eye, float)), Vector(C @ np.array(target, float))
    cam.location = e
    cam.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
