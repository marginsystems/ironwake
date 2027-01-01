"""Bakes the light of the city with Cycles.

base:  sky light, direct and bounced, plus the bounce of the moon. The moon's own light stays live.
fire:  the light of every fire, kept apart as direct and bounced, so the game can make it flicker.
Receivers are the atlas of the buildings, a map of the street and a grid of six-sided probes.
"""
import json, math, sys, time
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/bake/cache'
OUT = ROOT / 'public/world'
SAMPLES = int(sys.argv[1]) if len(sys.argv) > 1 else 96
t0 = time.time()
log = lambda *a: print(f'{time.time() - t0:6.1f}', *a, flush=True)

head = json.loads((CACHE / 'world.json').read_text())
blob = (CACHE / 'world.bin').read_bytes()
sky = json.loads((OUT / 'sky.json').read_text())
N = head['atlas']

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 3
scene.cycles.sample_clamp_indirect = 20
scene.cycles.use_denoising = False
scene.render.bake.use_clear = True

world = bpy.data.worlds.new('Sky')
scene.world = world
world.use_nodes = True
nt = world.node_tree
env = nt.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(str(OUT / 'sky.hdr'))
bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
nt.links.new(env.outputs['Color'], bg.inputs['Color'])

moon = bpy.data.objects.new('Moon', bpy.data.lights.new('Moon', 'SUN'))
scene.collection.objects.link(moon)
moon.data.color = sky['moonColor']
moon.data.angle = 0.03
mx, my, mz = sky['moon']
moon.rotation_euler = Vector((mx, -mz, my)).to_track_quat('Z', 'Y').to_euler()

lamps = []
for i, f in enumerate(head['fires']):
    d = bpy.data.lights.new(f'fire{i}', 'POINT')
    d.color = f['color']
    d.shadow_soft_size = 1.2
    o = bpy.data.objects.new(f'fire{i}', d)
    o.location = (f['at']['x'], -f['at']['z'], f['at']['y'])
    scene.collection.objects.link(o)
    # Blender watts spread over the sphere; the game counts irradiance = power / d^2
    lamps.append((d, f['power'] * 4 * math.pi))


def material(name, albedo, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    for n in list(tree.nodes):
        if n.type != 'OUTPUT_MATERIAL':
            tree.nodes.remove(n)
    out = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
    d = tree.nodes.new('ShaderNodeBsdfDiffuse')
    d.inputs['Color'].default_value = (*albedo, 1)
    tree.links.new(d.outputs[0], out.inputs['Surface'])
    if image:
        t = tree.nodes.new('ShaderNodeTexImage')
        t.image = image
        tree.nodes.active = t
    return m


def to_blender(a):
    return np.c_[a[:, 0], -a[:, 2], a[:, 1]]


def mesh_object(name, pos, tri, mats, uv=None, normals=None, slot=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(pos))
    me.vertices.foreach_set('co', pos.astype('f4').ravel())
    me.loops.add(tri.size)
    me.loops.foreach_set('vertex_index', tri.astype('i4').ravel())
    me.polygons.add(len(tri))
    me.polygons.foreach_set('loop_start', np.arange(0, tri.size, 3, dtype='i4'))
    for m in mats:
        me.materials.append(m)
    if slot is not None:
        me.polygons.foreach_set('material_index', slot.astype('i4'))
    me.update(calc_edges=True)
    if uv is not None:
        me.uv_layers.new(name='light').data.foreach_set('uv', uv[tri.ravel()].astype('f4').ravel())
    if normals is not None:
        me.polygons.foreach_set('use_smooth', np.ones(len(tri), bool))
        me.normals_split_custom_set_from_vertices(normals.tolist())
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def joined(name, parts, image=None):
    P, Nn, U, T, S, mats, base = [], [], [], [], [], [], 0
    for i, p in enumerate(parts):
        c = p['count']
        P.append(np.frombuffer(blob, '<f4', c * 3, p['position']).reshape(-1, 3))
        Nn.append(np.frombuffer(blob, '<f4', c * 3, p['normal']).reshape(-1, 3))
        if image:
            U.append(np.frombuffer(blob, '<f4', c * 2, p['light']).reshape(-1, 2))
        T.append(np.frombuffer(blob, '<u4', p['triangles'] * 3, p['index']).reshape(-1, 3).astype('i8') + base)
        S.append(np.full(p['triangles'], i))
        mats.append(material(f"{name}{p['surface']}", p['albedo'], image))
        base += c
    return mesh_object(name, to_blender(np.concatenate(P)), np.concatenate(T), mats, np.concatenate(U) if image else None,
                       to_blender(np.concatenate(Nn)), np.concatenate(S))


atlas = bpy.data.images.new('atlas', N, N, float_buffer=True, alpha=True)
shell = joined('shell', head['shell'], atlas)
joined('trim', head['trim'])

F = head['floor']
FW, FH = 256, 960
floor_img = bpy.data.images.new('floor', FW, FH, float_buffer=True, alpha=True)
x0, z0, x1, z1 = F['x'], F['z'], F['x'] + F['w'], F['z'] + F['d']
quad = np.array([[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]], 'f4')
floor = mesh_object('floor', to_blender(quad), np.array([[0, 1, 2], [0, 2, 3]]), [material('ground', head['ground'], floor_img)],
                    np.array([[0, 0], [0, 1], [1, 1], [1, 0]], 'f4'))
far = np.array([[-900, -0.05, -900], [-900, -0.05, 900], [900, -0.05, 900], [900, -0.05, -900]], 'f4')
mesh_object('far', to_blender(far), np.array([[0, 1, 2], [0, 2, 3]]), [material('far', head['ground'])])

BOX = np.array([[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]])
cv, ct = [], []
for i, (x, y, z, yaw) in enumerate(head['cars']):
    c, s = math.cos(yaw), math.sin(yaw)
    for k in range(8):
        lx, ly, lz = (0.85 if k & 1 else -0.85), (1.2 if k & 2 else 0.2), (2.3 if k & 4 else -2.3)
        cv.append([x + lx * c + lz * s, y + ly, z - lx * s + lz * c])
    ct.append(BOX + i * 8)
mesh_object('cars', to_blender(np.array(cv, 'f4')), np.concatenate(ct), [material('car', (0.1, 0.1, 0.1))])


def lights(sky_on, moon_on, fire_on):
    bg.inputs['Strength'].default_value = 1.0 if sky_on else 0.0
    moon.data.energy = sky['moonEnergy'] if moon_on else 0.0
    moon.hide_render = not moon_on
    for d, w in lamps:
        d.energy = w if fire_on else 0.0


def grab(img, kinds, margin):
    if 'FINISHED' not in bpy.ops.object.bake(type='DIFFUSE', pass_filter=set(kinds), margin=margin):
        raise RuntimeError('bake failed')
    px = np.empty(img.size[0] * img.size[1] * 4, 'f4')
    img.pixels.foreach_get(px)
    return px.reshape(img.size[1], img.size[0], 4)


def capture(ob, img, margin, name):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    lights(True, False, False)
    a = grab(img, ['DIRECT', 'INDIRECT'], margin)
    lights(False, True, False)
    b = grab(img, ['INDIRECT'], margin)
    lights(False, False, True)
    c = grab(img, ['DIRECT'], margin)
    d = grab(img, ['INDIRECT'], margin)
    res = dict(base=a[..., :3] + b[..., :3], direct=c[..., :3], bounce=d[..., :3], cover=a[..., 3])
    for k, v in res.items():
        if not np.isfinite(v).all():
            raise ValueError(f'{name} {k} is not finite')
        np.save(CACHE / f'{name}_{k}.npy', v)
    log(name, {k: round(float(v.mean()), 4) for k, v in res.items()})
    return res


capture(shell, atlas, 3, 'atlas')
capture(floor, floor_img, 0, 'floor')

g = head['grid']
nx, ny, nz = g['counts']
k, j, i = np.meshgrid(np.arange(nz), np.arange(ny), np.arange(nx), indexing='ij')
centres = np.array(g['origin']) + np.stack([i, j, k], -1).reshape(-1, 3) * np.array(g['spacing'])
axes = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], 'f4')
quads = []
for n in axes:
    a = np.array([0, 1, 0] if abs(n[0]) > .5 else [1, 0, 0], 'f4')
    b = np.cross(n, a)
    quads.append([(n + a * u + b * v) * 0.02 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
verts = (centres[:, None, None, :] + np.array(quads)[None]).reshape(-1, 3)
count = len(centres) * 6
cols = 256
rows = (count + cols - 1) // cols
r, c = np.divmod(np.arange(count), cols)
corner = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], 'f4')
uv = ((np.stack([c, r], -1)[:, None, :] + corner[None]) / np.array([cols, rows])).reshape(-1, 2)
base = np.arange(count)[:, None] * 4
tri = np.concatenate([base + [0, 1, 2], base + [0, 2, 3]], 1).reshape(-1, 3)
pimg = bpy.data.images.new('probes', cols * 2, rows * 2, float_buffer=True, alpha=True)
probes = mesh_object('probes', to_blender(verts), tri, [material('white', (1, 1, 1), pimg)], uv)
for ch in ('diffuse', 'glossy', 'transmission', 'shadow', 'volume_scatter'):
    setattr(probes, 'visible_' + ch, False)
scene.cycles.samples = max(48, SAMPLES)
res = capture(probes, pimg, 0, 'probes')
for key in ('base', 'direct', 'bounce'):
    v = res[key].reshape(rows, 2, cols, 2, 3).mean(axis=(1, 3)).reshape(-1, 3)[:count].reshape(-1, 6, 3)
    np.save(CACHE / f'probes_{key}.npy', v)
log('done')
