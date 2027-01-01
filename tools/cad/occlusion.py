"""Bakes ambient occlusion of every part into the shared atlas with Cycles.
Parts stand apart, so each one occludes only itself and stays right in every pose."""
import json, sys, time
from pathlib import Path
import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from meshlib import CACHE

L = np.load(CACHE / 'layout.npz')
SIZE = int(L['size'])
samples = int(sys.argv[1]) if len(sys.argv) > 1 else 32
T, UV, P = L['T'], L['UV'], L['P']


def spread(p):
    return np.stack([(p % 10) * 40.0, np.zeros(len(p)), (p // 10) * 40.0], 1)


def mesh(name, tris, uv=None):
    me = bpy.data.meshes.new(name)
    n = len(tris)
    me.vertices.add(n * 3)
    me.vertices.foreach_set('co', tris.reshape(-1).astype(np.float32))
    me.loops.add(n * 3)
    me.loops.foreach_set('vertex_index', np.arange(n * 3, dtype=np.int32))
    me.polygons.add(n)
    me.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    if uv is not None:
        me.uv_layers.new(name='uv').data.foreach_set('uv', uv.reshape(-1).astype(np.float32))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = samples
sc.cycles.use_denoising = False
w = bpy.data.worlds.new('w')
sc.world = w

uv = UV / SIZE
uv = np.stack([uv[..., 0], 1 - uv[..., 1]], -1)
ob = mesh('mech', T + spread(P)[:, None], uv)
mat = bpy.data.materials.new('m')
mat.use_nodes = True
ob.data.materials.append(mat)
img = bpy.data.images.new('ao', SIZE, SIZE, alpha=False, float_buffer=True)
node = mat.node_tree.nodes.new('ShaderNodeTexImage')
node.image = img
mat.node_tree.nodes.active = node
bpy.context.view_layer.objects.active = ob
ob.select_set(True)

out = {}
for key, dist in (('near', 0.35), ('far', 2.5)):
    t0 = time.time()
    w.light_settings.distance = dist
    bpy.ops.object.bake(type='AO', margin=4, use_clear=True)
    a = np.empty(SIZE * SIZE * 4, np.float32)
    img.pixels.foreach_get(a)
    out[key] = a.reshape(SIZE, SIZE, 4)[::-1, :, 0].copy()
    print(f'occlusion {key}: {time.time() - t0:.0f}s, mean {out[key][out[key] > 0].mean():.2f}', flush=True)
np.savez(CACHE / 'ao.npz', **out)
