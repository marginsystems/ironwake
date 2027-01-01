"""Packs surfaces and models from the cache into public/world and public/mech."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

HERE = Path(__file__).parent
CACHE = HERE / 'cache'
OUT = HERE / '../../public/world'
MECH = HERE / '../../public/mech'
SOURCES = json.loads((HERE / 'sources.json').read_text())
META = json.loads((CACHE / 'meta.json').read_text())
(OUT / 'surfaces').mkdir(parents=True, exist_ok=True)
(OUT / 'models').mkdir(parents=True, exist_ok=True)
MECH.mkdir(parents=True, exist_ok=True)
only = sys.argv[1:]
record_path = OUT / 'assets.json'
record = json.loads(record_path.read_text()) if record_path.exists() else {'surfaces': {}, 'models': {}}


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def load(name, role):
    return np.asarray(Image.open(CACHE / name / f'{role}.jpg').convert('RGB'), float) / 255


def save(a, path, q=92):
    Image.fromarray(np.clip(np.rint(a * 255), 0, 255).astype('uint8')).save(path, quality=q, method=5)


def spread(a, lo=2, hi=98):
    p, q = np.percentile(a, [lo, hi])
    return np.clip((a - p) / max(q - p, 1e-6), 0, 1)


def credit(name, asset):
    return {'asset': asset, 'source': f'https://polyhaven.com/a/{asset}', 'authors': META[name]['authors']}


for name, s in SOURCES['surfaces'].items():
    if only and name not in only:
        continue
    entry = {**credit(name, s['asset']), 'metres': round(META[name]['dimensions'][0] / 1000, 3)}
    img = Image.open(CACHE / name / 'color.jpg').convert('RGB')
    entry['pixels'] = img.size[0]
    entry['average'] = linear(np.asarray(img.resize((128, 128)), float) / 255).mean((0, 1)).round(4).tolist()
    if s.get('raw'):
        entry['used'] = 'mech detail'
    else:
        img.save(OUT / 'surfaces' / f'{name}_color.webp', quality=90, method=5)
        Image.open(CACHE / name / 'normal.jpg').convert('RGB').save(OUT / 'surfaces' / f'{name}_normal.webp', quality=92, method=5)
        arm = load(name, 'arm')
        if s.get('height'):
            arm[..., 2] = spread(load(name, 'height')[..., 0], 1, 99)
        save(arm, OUT / 'surfaces' / f'{name}_arm.webp', 90)
    record['surfaces'][name] = entry
    print(name, entry, flush=True)

if not only or 'detail' in only:
    # Fine surface detail for the mech, taken from three photographed metal sheets.
    # detail.webp: R fine scratches and dents, G chipped paint, B broad grime.
    Y = np.array([.2126, .7152, .0722])
    paint, wear, grime = load('paint', 'color'), load('wear', 'color'), load('grime', 'color')
    fine = paint @ Y
    fine = spread(fine - gaussian_filter(fine, 40, mode='wrap'), 1, 99)
    chips = spread(wear[..., 0] - wear[..., 2], 5, 99.5)
    broad = spread(grime @ Y, 2, 98)
    save(np.stack([fine, chips, broad], -1), MECH / 'detail.webp')
    n = load('paint', 'normal') * 2 - 1
    m = load('wear', 'normal') * 2 - 1
    xy = n[..., :2] * 1.6 + m[..., :2] * .6
    v = np.concatenate([xy, np.ones_like(xy[..., :1])], -1)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    save(v * .5 + .5, MECH / 'detail_normal.webp', 94)


def cli(*args):
    subprocess.run(['npx', '--yes', '@gltf-transform/cli@4', *map(str, args)], check=True, stdout=subprocess.DEVNULL)


def triangles(g):
    return sum(g['accessors'][p['indices']]['count'] // 3 for m in g['meshes'] for p in m['primitives'])


for name, m in SOURCES['models'].items():
    if only and name not in only:
        continue
    folder = CACHE / name
    g = json.loads((folder / 'model.gltf').read_text())
    before = triangles(g)
    if 'only' in m:
        keep = [i for i, n in enumerate(g['nodes']) if n.get('name') in m['only']]
        for i in keep:
            g['nodes'][i].pop('translation', None)
        g['scenes'][0]['nodes'] = keep
    for mat in g['materials']:
        mat.pop('extensions', None)
    g.pop('extensionsUsed', None)
    src = folder / 'ready.gltf'
    src.write_text(json.dumps(g))
    tmp = folder / 'step.glb'
    out = OUT / 'models' / f'{name}.glb'
    cli('prune', src, tmp)
    cli('flatten', tmp, tmp)
    cli('join', tmp, tmp)
    if 'keep' in m:
        cli('weld', tmp, tmp)
        cli('simplify', tmp, tmp, '--ratio', m['keep'], '--error', 0.02)
    cli('webp', tmp, tmp, '--quality', 90)
    cli('meshopt', tmp, out, '--level', 'medium')
    raw = out.read_bytes()
    head = json.loads(raw[20:20 + int.from_bytes(raw[12:16], 'little')])
    record['models'][name] = {**credit(name, m['asset']), 'trianglesBefore': before, 'triangles': triangles(head), 'bytes': len(raw)}
    print(name, record['models'][name], flush=True)

record['sky'] = credit('sky', META['sky']['asset'])
record_path.write_text(json.dumps(record, indent=1) + '\n')
