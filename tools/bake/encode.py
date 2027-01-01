"""Denoises the baked passes and packs them for the game.

light.webp, floor.webp        base light, sRGB of value / range
fire.webp, floorfire.webp     R direct fire light, G bounced fire light, as sqrt(value / fireRange)
probes.bin                    four RGBA8 volumes, x fastest:
  0  direction of base light * .5 + .5, strength
  1  colour of that direction, ambient
  2  direction of fire light * .5 + .5, bounced fire ambient
  3  direct fire ambient, direct fire along the direction, bounced fire along the direction, 1
Magnitudes are stored as sqrt(value / scale).
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter, median_filter, gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/bake/cache'
OUT = ROOT / 'public/world'
head = json.loads((CACHE / 'world.json').read_text())
Y = np.array([.2126, .7152, .0722])
FY = float(np.array(head['fireColor']) @ Y)
load = lambda n: np.load(CACHE / f'{n}.npy').astype('f8')


def clean(rgb, lit, size):
    w = uniform_filter(lit, size)
    one = lambda a: uniform_filter(median_filter(a, 3) * lit, size) / np.maximum(w, 1e-3)
    out = one(rgb) if rgb.ndim == 2 else np.stack([one(rgb[..., k]) for k in range(3)], -1)
    return out


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def save(a, name):
    Image.fromarray(np.rint(np.clip(a[::-1], 0, 1) * 255).astype('uint8')).save(OUT / name, quality=93, method=5)


maps = {}
for n, size in (('atlas', 5), ('floor', 5)):
    base = load(f'{n}_base')
    lit = (base.sum(-1) > 1e-6).astype('f8')
    maps[n] = (clean(base, lit, size), clean(load(f'{n}_direct') @ Y / FY, lit, 3), clean(load(f'{n}_bounce') @ Y / FY, lit, size + 2), lit)
top = max(float(np.percentile(m[0].max(-1)[m[3] > 0], 99.8)) for m in maps.values())
ftop = max(float(np.percentile(m[1][m[3] > 0], 99.5)) for m in maps.values())
for n, (a, b) in (('atlas', ('light.webp', 'fire.webp')), ('floor', ('floor.webp', 'floorfire.webp'))):
    base, d, i, lit = maps[n]
    save(srgb(base / top), a)
    save(np.stack([np.sqrt(np.clip(d / ftop, 0, 1)), np.sqrt(np.clip(i / ftop, 0, 1)), np.zeros_like(d)], -1), b)
    print(n, 'cover', round(lit.mean(), 2), 'base', base[lit > 0].mean(0).round(4), 'fire direct', d[lit > 0].mean().round(3), 'bounce', i[lit > 0].mean().round(3))

g = head['grid']
nx, ny, nz = g['counts']
base = load('probes_base')
fd, fi = load('probes_direct') @ Y / FY, load('probes_bounce') @ Y / FY
shape = (nz, ny, nx)
ok = (base.max((1, 2)) > 2e-3).reshape(shape)
print('dark probes', int((~ok).sum()), 'of', ok.size)


def fill(v):
    v = v.reshape(shape + (-1,)).copy()
    good = ok.copy()
    while not good.all():
        acc, wt = np.zeros_like(v), np.zeros(shape)
        for ax in range(3):
            for s in (1, -1):
                src = np.roll(v * good[..., None], s, ax)
                has = np.roll(good, s, ax).astype(float)
                idx = [slice(None)] * 3
                idx[ax] = 0 if s == 1 else -1
                has[tuple(idx)] = 0
                acc += src * has[..., None]
                wt += has
        new = ~good & (wt > 0)
        v[new] = acc[new] / wt[new][:, None]
        good |= new
    v = np.stack([gaussian_filter(v[..., k], 0.6, mode='nearest') for k in range(v.shape[-1])], -1)
    return v.reshape(len(base), -1)


base = fill(base).reshape(-1, 6, 3)
fd, fi = fill(fd), fill(fi)


def reduce(vals):
    P, M = vals[:, ::2], vals[:, 1::2]
    return ((P + M) / 2).mean(1), (P - M) / 2


mean, half = reduce(base)
d = half @ Y
strength = np.linalg.norm(d, axis=1)
way = d / np.maximum(strength, 1e-9)[:, None]
color = np.maximum((half * way[..., None]).sum(1), 0)
ambient = mean @ Y
tint = mean.sum(0) / ambient.sum()
scale = float(max(strength.max(), color.max(), ambient.max())) * 1.001

dm, dh = reduce(fd)
im, ih = reduce(fi)
fdir = dh + ih
fway = fdir / np.maximum(np.linalg.norm(fdir, axis=1), 1e-9)[:, None]
dl, il = np.maximum((dh * fway).sum(1), 0), np.maximum((ih * fway).sum(1), 0)
fscale = float(np.percentile(np.maximum(dm, dl), 99.9)) * 1.001
iscale = float(max(im.max(), il.max())) * 1.001
q = lambda v, s: np.sqrt(np.clip(v / s, 0, 1))
vols = [np.c_[way * .5 + .5, q(strength, scale)], np.c_[q(color, scale), q(ambient, scale)],
        np.c_[fway * .5 + .5, q(im, iscale)], np.c_[q(dm, fscale), q(dl, fscale), q(il, iscale), np.ones(len(dm))]]
np.rint(np.clip(np.concatenate(vols), 0, 1) * 255).astype('u1').tofile(OUT / 'probes.bin')
print('probes: ambient', np.percentile(ambient, [5, 50, 95]).round(4), 'fire direct', np.percentile(dm, [50, 95]).round(3), 'bounce', np.percentile(im, [50, 95]).round(4))
json.dump({**g, 'stamp': head['stamp'], 'atlas': head['atlas'], 'texelsPerMetre': round(head['density'], 2), 'floor': head['floor'],
           'range': round(top, 5), 'fireRange': round(ftop, 4), 'scale': round(scale, 5), 'fireScale': round(fscale, 4), 'bounceScale': round(iscale, 5),
           'tint': tint.round(4).tolist(), 'open': round(float(np.percentile(base[:, 2] @ Y, 95)), 5)}, open(OUT / 'light.json', 'w'), indent=1)
