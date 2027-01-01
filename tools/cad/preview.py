"""Renders inspection views of the assembled CAD model with Cycles."""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy
import numpy as np
from blend import CACHE, MAN, reset, load_part, flat_material, place, look

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out = Path(args[0]) if args else CACHE / 'preview'
out.mkdir(parents=True, exist_ok=True)
poses = json.loads((CACHE / 'poses.json').read_text())
sc = reset(24)
get = flat_material()
meshes = {s: load_part(s, get) for s in sorted({q['shape'] for q in poses['stand']})}
print('triangles drawn', sum(len(meshes[q['shape']].polygons) for q in poses['stand']))

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.55, 0.6, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy = 3.5; sun.data.angle = 0.1; sun.rotation_euler = (math.radians(50), 0, math.radians(35))
bpy.ops.mesh.primitive_plane_add(size=400)
g = bpy.data.materials.new('g'); g.use_nodes = True; g.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.18, 0.18, 0.18, 1)
bpy.context.object.data.materials.append(g)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 60
sc.render.resolution_x, sc.render.resolution_y = 900, 1000
sc.render.image_settings.file_format = 'JPEG'
VIEWS = {
    'front': ('stand', (24, 12, 44), (0, 10, 0)),
    'face': ('stand', (0, 10, 50), (0, 10, 0)),
    'side': ('stand', (50, 10, 0), (0, 10, 0)),
    'back': ('stand', (-26, 15, -42), (0, 10, 0)),
    'stride': ('stride', (44, 10, 22), (0, 9.5, 0)),
    'crouch': ('crouch', (32, 10, 32), (0, 6.5, 1)),
    'head': ('stand', (7, 20, 15), (0, 16.5, 1.5)),
    'knee': ('stride', (14, 6, 8), (2.3, 5.5, 1.5)),
    'torso': ('stand', (12, 16, 22), (0, 14.5, 0)),
}
for v in (','.join(args[1:]).split(',') if len(args) > 1 else VIEWS):
    pose, eye, tgt = VIEWS[v]
    obs = place(poses[pose], meshes)
    look(cam, eye, tgt)
    sc.render.filepath = str(out / f'{v}.jpg')
    bpy.ops.render.render(write_still=True)
    for o in obs:
        bpy.data.objects.remove(o)
