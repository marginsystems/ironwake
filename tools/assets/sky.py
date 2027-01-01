"""Turns the 4K night photograph into the sky over the burning city.

The bright moon is taken out and replaced by a live light. The clouds are lifted so the moon
stands higher, turned to the wanted azimuth, cooled and exposed to the irradiance in
sources.json. A warm glow from the fires is added under the clouds near the horizon.
sky.webp keeps all 4096 x 2048 pixels as sqrt(light / range). sky.hdr is a small copy for
reflections and for the light bake. Azimuth is measured from +X towards +Z.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from hdr import read_hdr

OUT = HERE / '../../public/world'
cfg = json.loads((HERE / 'sources.json').read_text())['sky']
Y = np.array([.2126, .7152, .0722])

a = read_hdr(HERE / 'cache/sky.hdr')
H, W, _ = a.shape
assert (W, H) == (4096, 2048)
th = (np.arange(H) + .5) / H * np.pi
ph = ((np.arange(W) + .5) / W - .5) * 2 * np.pi
dw = (np.pi / H) * (2 * np.pi / W) * np.sin(th)[:, None]

lum = gaussian_filter(a[:H // 2].mean(-1), 4)
y, x = np.unravel_index(lum.argmax(), lum.shape)
el, az = np.pi / 2 - th[y], ph[x]
print('measured elevation', np.degrees(el), 'peak', a.max(), 'median', np.median(a[:H // 2]))
cap = np.percentile(a[:H // 2] @ Y, 99.0)
l = a @ Y
sky = a * (np.minimum(l, cap + (l - cap).clip(0) * .08) / np.maximum(l, 1e-9))[..., None]

up = np.degrees(np.pi / 2 - th)
to = cfg['elevation']
was = max(np.degrees(el), 6)
lift = np.where(up <= 0, up, np.where(up < to, up * was / to, was + (up - to) * (90 - was) / (90 - to)))
rows = (90 - lift) / 180 * H - .5
grid = [np.repeat(np.clip(rows, 0, H - 1)[:, None], W, 1), np.repeat(np.arange(W, dtype=float)[None], H, 0)]
sky = np.stack([map_coordinates(sky[..., k], grid, order=1) for k in range(3)], -1)
sky = np.roll(sky, int(round((math.radians(cfg['azimuth']) - az) / (2 * np.pi) * W)), 1)
az, el = math.radians(cfg['azimuth']), math.radians(to)

weight = (dw * np.cos(th)[:, None] * (np.cos(th)[:, None] > 0))[..., None]
l = sky @ Y
sky = (l[..., None] * .6 + sky * .4) * np.array(cfg['tint'])
sky = sky * (cfg['sky'] / ((sky * weight).sum((0, 1)) @ Y))
E = (sky * weight).sum((0, 1))

# Cloud relief catches the light of the fires from below.
l = sky @ Y
relief = np.clip(l / (gaussian_filter(l, 60, mode=('nearest', 'wrap')) + 1e-6), .3, 2.5)
rng = np.random.default_rng(7)
spots = np.zeros(W)
for c, w, k in ((-1.57, .5, 1.0), (-2.3, .3, .8), (-.7, .35, .7), (.4, .4, .5), (1.6, .6, .6), (2.6, .3, .7)):
    d = np.angle(np.exp(1j * (ph - c)))
    spots += k * np.exp(-(d / w) ** 2)
spots = .25 + spots
fall = np.exp(-np.maximum(up, 0) / 14)[:, None]
glow = (spots[None] * fall * (.35 + .9 * relief ** 2))[..., None] * np.array([1.0, .34, .08]) * cfg['sky'] * .55
sky = sky + glow

band = (up > 1) & (up < 6)
horizon = sky[band].mean(0)
ground = np.array([.5, .3, .2]) * cfg['sky'] * .08
fade = np.clip(-up / 10, 0, 1)[:, None, None]
sky = sky * (1 - fade) + ground * fade

R = float(np.percentile(sky.max(-1), 99.9))
code = np.sqrt(np.clip(sky / R, 0, 1))
code = np.clip(np.rint(code * 255 + rng.uniform(-.5, .5, code.shape)), 0, 255).astype(np.uint8)
OUT.mkdir(parents=True, exist_ok=True)
Image.fromarray(code).save(OUT / 'sky.webp', quality=95, method=5)

small = sky.reshape(H // 8, 8, W // 8, 8, 3).mean((1, 3))
small = np.stack([gaussian_filter(small[..., k], .7, mode=('nearest', 'wrap')) for k in range(3)], -1)
m = small.max(-1)
mant, ex = np.frexp(m)
s = np.where(m > 1e-32, mant * 256 / np.maximum(m, 1e-32), 0)
rgbe = np.concatenate([(small * s[..., None]).astype(np.uint8), np.where(m > 1e-32, ex + 128, 0)[..., None].astype(np.uint8)], -1)
with open(OUT / 'sky.hdr', 'wb') as f:
    f.write(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {small.shape[0]} +X {small.shape[1]}\n'.encode())
    f.write(rgbe.tobytes())

c = np.array(cfg['moon'])
strength = cfg['strength'] * cfg['sky']
towards = [math.cos(el) * math.cos(az), math.sin(el), math.cos(el) * math.sin(az)]
json.dump({
    'asset': cfg['asset'], 'source': f'https://polyhaven.com/a/{cfg["asset"]}', 'width': W, 'height': H,
    'range': round(R, 5), 'azimuth': cfg['azimuth'],
    'moon': [round(t, 5) for t in towards], 'moonColor': cfg['moon'], 'moonEnergy': round(float(strength / (c @ Y)), 4),
    'skyIrradiance': E.round(4).tolist(), 'horizon': horizon.reshape(32, -1, 3).mean(1).round(4).tolist(),
}, open(OUT / 'sky.json', 'w'), indent=1)
print('sky', E, 'range', R)
