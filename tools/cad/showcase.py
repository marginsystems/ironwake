"""Renders the textured mech with Cycles to check the baked maps."""
import json, math, sys
from pathlib import Path
import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from blend import CACHE, C, GLOW, reset, place, look

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
L = np.load(CACHE / 'layout.npz')
INFO = json.loads((CACHE / 'layout.json').read_text())
poses = json.loads((CACHE / 'poses.json').read_text())
SIZE = int(L['size'])
sc = reset(48)

mat = bpy.data.materials.new('mech')
mat.use_nodes = True
nt = mat.node_tree
b = nt.nodes['Principled BSDF']


def tex(n, data):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(str(CACHE / f'tex/{n}.webp'))
    if data:
        t.image.colorspace_settings.name = 'Non-Color'
    return t


c, o, n = tex('color', False), tex('orm', True), tex('normal', True)
sep = nt.nodes.new('ShaderNodeSeparateColor')
nt.links.new(o.outputs[0], sep.inputs[0])
mul = nt.nodes.new('ShaderNodeMix')
mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
mul.inputs[0].default_value = 0.6
nt.links.new(c.outputs[0], mul.inputs[6])
nt.links.new(sep.outputs[0], mul.inputs[7])
nt.links.new(mul.outputs[2], b.inputs['Base Color'])
nt.links.new(sep.outputs[1], b.inputs['Roughness'])
nt.links.new(sep.outputs[2], b.inputs['Metallic'])
nm = nt.nodes.new('ShaderNodeNormalMap')
nt.links.new(n.outputs[0], nm.inputs['Color'])
nt.links.new(nm.outputs[0], b.inputs['Normal'])
mats = [mat]
slot = {}
for i, m in enumerate(INFO['mats']):
    if m.startswith('glow_'):
        g = bpy.data.materials.new(m)
        g.use_nodes = True
        e = g.node_tree.nodes['Principled BSDF']
        e.inputs['Emission Color'].default_value = (*GLOW.get(m[5:], (0.2, 0.7, 1.0)), 1)
        e.inputs['Emission Strength'].default_value = 8
        slot[i] = len(mats)
        mats.append(g)

meshes = {}
for pi, name in enumerate(INFO['names']):
    s = L['P'] == pi
    T = L['T'][s] @ C.T
    N = L['N'][s] @ C.T
    uv = L['UV'][s] / SIZE
    uv[..., 1] = 1 - uv[..., 1]
    k = len(T)
    me = bpy.data.meshes.new(name)
    me.from_pydata(T.reshape(-1, 3).tolist(), [], np.arange(k * 3).reshape(-1, 3).tolist())
    me.uv_layers.new(name='uv').data.foreach_set('uv', uv.reshape(-1).astype(np.float32))
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', np.array([slot.get(int(m), 0) for m in L['M'][s]], np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(k, bool))
    me.normals_split_custom_set(N.reshape(-1, 3).tolist())
    meshes[name] = me

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.45, 0.5, 0.6, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
for e, r, col in ((4.0, (50, 0, 35), (1, 0.95, 0.9)), (3.0, (70, 0, 200), (1, 0.6, 0.35))):
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
    sun.data.energy = e; sun.data.angle = 0.08; sun.data.color = col; sun.rotation_euler = [math.radians(a) for a in r]
bpy.ops.mesh.primitive_plane_add(size=400)
g = bpy.data.materials.new('g'); g.use_nodes = True; g.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.08, 0.08, 0.08, 1)
bpy.context.object.data.materials.append(g)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 60
sc.render.resolution_x, sc.render.resolution_y = 1000, 1100
sc.render.image_settings.file_format = 'JPEG'
VIEWS = {'front': ('stand', (24, 12, 44), (0, 10, 0)), 'back': ('stand', (-26, 15, -42), (0, 10, 0)), 'side': ('stride', (44, 10, 22), (0, 9.5, 0)),
         'head': ('stand', (6, 19.5, 13), (0, 17.5, 1.5)), 'torso': ('stand', (12, 16, 22), (0, 14.5, 0)), 'knee': ('stride', (14, 6, 10), (2.3, 5.5, 1.5))}
for v, (pose, eye, tgt) in VIEWS.items():
    obs = place(poses[pose], meshes)
    look(cam, eye, tgt)
    sc.render.filepath = str(out / f'{v}.jpg')
    bpy.ops.render.render(write_still=True)
    for ob in obs:
        bpy.data.objects.remove(ob)
