"""Writes public/mech/mech.glb: one node per rigid part with its origin on the pivot, one shared
material with the baked maps, and a _GLOW attribute naming the light circuit of each vertex."""
import hashlib, io, json, struct, sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from meshlib import ROOT, CACHE, KIT, MANIFEST

MAN = json.loads(MANIFEST.read_text())
L = np.load(CACHE / 'layout.npz')
INFO = json.loads((CACHE / 'layout.json').read_text())
SIZE = int(L['size'])
glow0 = INFO['mats'].index('glow_' + MAN['glows'][0])

blob = bytearray()
doc = dict(asset=dict(version='2.0', generator='ironwake tools/cad/glb.py'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[],
           accessors=[], bufferViews=[], buffers=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)],
           extensionsUsed=['EXT_texture_webp', 'KHR_mesh_quantization'], extensionsRequired=['EXT_texture_webp', 'KHR_mesh_quantization'])


def view(data, target=None, stride=None):
    while len(blob) % 4:
        blob.append(0)
    v = dict(buffer=0, byteOffset=len(blob), byteLength=len(data))
    if target:
        v['target'] = target
    if stride:
        v['byteStride'] = stride
    blob.extend(data)
    doc['bufferViews'].append(v)
    return len(doc['bufferViews']) - 1


def acc(arr, ctype, kind, target=34962, norm=False, stride=None, bounds=False):
    a = dict(bufferView=view(arr.tobytes(), target, stride), componentType=ctype, count=len(arr), type=kind)
    if norm:
        a['normalized'] = True
    if bounds:
        a['min'], a['max'] = arr.min(0).tolist(), arr.max(0).tolist()
    doc['accessors'].append(a)
    return len(doc['accessors']) - 1


for i, n in enumerate(('color', 'orm', 'normal')):
    doc['images'].append(dict(name=n, mimeType='image/webp', bufferView=view((CACHE / f'tex/{n}.webp').read_bytes())))
    doc['textures'].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=i))))
doc['materials'] = [dict(name='mech', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=1)),
                         occlusionTexture=dict(index=1), normalTexture=dict(index=2))]

T, N, UV, M, P = L['T'], L['N'], L['UV'] / SIZE, L['M'], L['P']
verts = tris = 0
for pi, name in enumerate(INFO['names']):
    s = P == pi
    g = np.repeat(np.maximum(M[s] - glow0 + 1, 0), 3)
    rec = np.zeros(s.sum() * 3, dtype=[('p', '<f4', 3), ('n', 'i1', 4), ('uv', '<u2', 2), ('g', 'u1', 4)])
    rec['p'] = T[s].reshape(-1, 3)
    rec['n'][:, :3] = np.rint(N[s].reshape(-1, 3) * 127)
    rec['uv'] = np.rint(np.clip(UV[s].reshape(-1, 2), 0, 1) * 65535)
    rec['g'][:, 0] = g
    uniq, inv = np.unique(rec, return_inverse=True)
    inv = inv.reshape(-1)
    pos = np.ascontiguousarray(uniq['p'])
    attrs = dict(POSITION=acc(pos, 5126, 'VEC3', bounds=True), NORMAL=acc(np.ascontiguousarray(uniq['n']), 5120, 'VEC3', norm=True, stride=4),
                 TEXCOORD_0=acc(np.ascontiguousarray(uniq['uv']), 5123, 'VEC2', norm=True),
                 _GLOW=acc(np.ascontiguousarray(uniq['g']), 5121, 'SCALAR', stride=4))
    ind = acc(inv.astype('<u2'), 5123, 'SCALAR', 34963) if len(uniq) < 65536 else acc(inv.astype('<u4'), 5125, 'SCALAR', 34963)
    doc['meshes'].append(dict(name=name, primitives=[dict(attributes=attrs, indices=ind, material=0)]))
    doc['nodes'].append(dict(name=name, mesh=pi))
    doc['scenes'][0]['nodes'].append(pi)
    verts += len(uniq)
    tris += int(s.sum())

# labelled markers that prove the axes and the scale after loading
for k, at in (('axis_x', [1, 0, 0]), ('axis_y', [0, 2, 0]), ('axis_z', [0, 0, 3])):
    doc['scenes'][0]['nodes'].append(len(doc['nodes']))
    doc['nodes'].append(dict(name=k, translation=at))

while len(blob) % 4:
    blob.append(0)
doc['buffers'].append(dict(byteLength=len(blob)))
js = json.dumps(doc, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
data = struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)
out = ROOT / ('public/mech/kit.glb' if KIT else 'public/mech/mech.glb')
out.write_bytes(data)
src = hashlib.sha256(b''.join((ROOT / 'tools/cad' / f).read_bytes() for f in (('kin.py', 'kit.py', 'common.py', 'kitspec.py', 'kitparts.py', 'kitfoes.py') if KIT else ('kin.py', 'kit.py', 'common.py', 'leg.py', 'arm.py', 'hull.py', 'parts.py', 'clear.py')))).hexdigest()
(ROOT / ('cad/kit-build.json' if KIT else 'cad/build.json')).write_text(json.dumps(dict(source=src[:16], parts=len(INFO['names']), vertices=verts, triangles=tris, atlas=SIZE,
                                                     texelsPerMetre=round(float(L['density']), 1), bytes=len(data)), indent=1) + '\n')
print(f'{out.name} {len(data) / 1e6:.1f} MB, {verts} vertices, {tris} triangles')
