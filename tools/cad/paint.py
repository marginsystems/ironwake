"""Paints the mech's atlas: base colour, occlusion-roughness-metalness and tangent normals.

Each texel knows its place on its part, its material, its distance to the nearest crease and
the occlusion Cycles baked. From those come panel seams, rivets, chipped edges, rust runs,
soot, dust and stencilled markings. The photographed wear comes from public/mech/detail.webp.
"""
import json, sys, time
from pathlib import Path
import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).parent))
from meshlib import ROOT, CACHE, FU, FV, KIT, MANIFEST

MAN = json.loads(MANIFEST.read_text())
L = np.load(CACHE / 'layout.npz')
INFO = json.loads((CACHE / 'layout.json').read_text())
AO = np.load(CACHE / 'ao.npz')
SIZE = int(L['size'])
NAMES, MATS = INFO['names'], INFO['mats']
T, UV = L['T'], L['UV']
t0 = time.time()


@njit(cache=True)
def raster(uv, size):
    tid = np.full((size, size), -1, np.int32)
    bc = np.zeros((size, size, 2), np.float32)
    for i in range(len(uv)):
        a, b, c = uv[i, 0], uv[i, 1], uv[i, 2]
        x0, x1 = max(int(min(a[0], b[0], c[0])) - 1, 0), min(int(max(a[0], b[0], c[0])) + 1, size - 1)
        y0, y1 = max(int(min(a[1], b[1], c[1])) - 1, 0), min(int(max(a[1], b[1], c[1])) + 1, size - 1)
        det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(det) < 1e-12:
            continue
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + 0.5, y + 0.5
                w0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / det
                w1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / det
                w2 = 1 - w0 - w1
                if w0 >= 0 and w1 >= 0 and w2 >= 0:
                    tid[y, x] = i
                    bc[y, x, 0], bc[y, x, 1] = w0, w1
    # slivers thinner than a texel still get one
    for i in range(len(uv)):
        x = min(max(int((uv[i, 0, 0] + uv[i, 1, 0] + uv[i, 2, 0]) / 3), 0), size - 1)
        y = min(max(int((uv[i, 0, 1] + uv[i, 1, 1] + uv[i, 2, 1]) / 3), 0), size - 1)
        if tid[y, x] < 0:
            tid[y, x] = i
            bc[y, x, 0], bc[y, x, 1] = 0.333, 0.333
    return tid, bc


@njit(cache=True)
def h3(x, y, z):
    h = (x * 374761393 + y * 668265263 + z * 1440662683) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


@njit(cache=True)
def vnoise(x, y, z):
    fx, fy, fz = np.floor(x), np.floor(y), np.floor(z)
    i, j, k = np.int64(fx), np.int64(fy), np.int64(fz)
    u, v, w = x - fx, y - fy, z - fz
    u, v, w = u * u * (3 - 2 * u), v * v * (3 - 2 * v), w * w * (3 - 2 * w)
    a = h3(i, j, k) * (1 - u) + h3(i + 1, j, k) * u
    b = h3(i, j + 1, k) * (1 - u) + h3(i + 1, j + 1, k) * u
    c = h3(i, j, k + 1) * (1 - u) + h3(i + 1, j, k + 1) * u
    d = h3(i, j + 1, k + 1) * (1 - u) + h3(i + 1, j + 1, k + 1) * u
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w


@njit(parallel=True, cache=True)
def fbm(p, f, octaves, seed):
    out = np.zeros(len(p), np.float32)
    for i in prange(len(p)):
        s, amp, tot, q = 0.0, 0.5, 0.0, f
        for o in range(octaves):
            s += amp * vnoise(p[i, 0] * q + seed * 17.1 + o * 3.3, p[i, 1] * q + o * 7.7, p[i, 2] * q + seed * 5.3)
            tot += amp
            amp *= 0.5
            q *= 2.07
        out[i] = s / tot
    return out


@njit(parallel=True, cache=True)
def panels(q, cell, seed):
    """Irregular plate layout on a plane. Returns distance to the seam, plate id and distance to a rivet."""
    n = len(q)
    seam, pid, rivet = np.zeros(n, np.float32), np.zeros(n, np.float32), np.zeros(n, np.float32)
    for i in prange(n):
        x, y, s = q[i, 0], q[i, 1], np.int64(q[i, 2]) + seed
        row = np.int64(np.floor(y / cell))
        off = h3(row, s, 1) * cell
        cw = cell * (1.1 + 0.9 * h3(row, s, 2))
        col = np.int64(np.floor((x + off) / cw))
        lx, ly = (x + off) - col * cw, y - row * cell
        w, h = cw, cell
        r = h3(col, row, s)
        sub = 0
        if r < 0.35:
            cut = w * (0.35 + 0.3 * h3(col, row, s + 9))
            if lx > cut:
                lx -= cut; w -= cut; sub = 1
            else:
                w = cut
        elif r < 0.6:
            cut = h * (0.4 + 0.2 * h3(col, row, s + 9))
            if ly > cut:
                ly -= cut; h -= cut; sub = 1
            else:
                h = cut
        seam[i] = min(lx, w - lx, ly, h - ly)
        pid[i] = h3(col * 2 + sub, row, s + 31)
        # rivets in the corners of some plates
        if h3(col, row, s + 77) < 0.55:
            m = 0.07
            dx, dy = min(lx, w - lx) - m, min(ly, h - ly) - m
            if w > 0.5 and h3(col, row, s + 5) < 0.5:
                k = max(1.0, np.floor((w - 2 * m) / 0.22))
                st = (w - 2 * m) / k
                dx = (lx - m) - np.round((lx - m) / st) * st
                if lx < m * 0.5 or lx > w - m * 0.5:
                    dx = 1.0
            rivet[i] = np.sqrt(dx * dx + dy * dy)
        else:
            rivet[i] = 1.0
    return seam, pid, rivet


tid, bc = raster(UV.astype(np.float64), SIZE)
mask = tid >= 0
ys, xs = np.nonzero(mask)
I = tid[ys, xs]
w = np.c_[bc[ys, xs], 1 - bc[ys, xs].sum(1)].astype(np.float64)
pos = (T[I] * w[..., None]).sum(1)
nor = (L['N'][I] * w[..., None]).sum(1)
nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
M, P, D, S, CH = L['M'][I], L['P'][I], L['D'][I], L['S'][I], L['CH'][I]
print(f'{len(I)} texels ({len(I) / SIZE ** 2:.0%}) {time.time() - t0:.0f}s', flush=True)

# distance to creases, per part
d_out, d_in = np.full(len(I), 1.0), np.full(len(I), 1.0)
for pi in range(len(NAMES)):
    sel = np.nonzero(P == pi)[0]
    for key, dst in (('convex', d_out), ('concave', d_in)):
        pts = L[key][L[key + 'P'] == pi]
        if len(pts) and len(sel):
            dst[sel] = cKDTree(pts).query(pos[sel], distance_upper_bound=0.5, workers=-1)[0]
d_out, d_in = np.minimum(d_out, 0.5), np.minimum(d_in, 0.5)
print(f'creases {time.time() - t0:.0f}s', flush=True)


def soft(a):
    m = mask.astype(np.float32)
    return (gaussian_filter(a * m, 1.2) / np.maximum(gaussian_filter(m, 1.2), 1e-3))[ys, xs]


ao_n, ao_f = soft(AO['near']), soft(AO['far'])

# photographed detail, projected along the chart's plane
det = np.asarray(Image.open(ROOT / 'public/mech/detail.webp').convert('RGB'), np.float32) / 255
u2 = (pos * FU[D]).sum(1)
v2 = (pos * FV[D]).sum(1)
shift = (P * 3.71) % 50


def photo(ch, metres, o=0.0):
    n = det.shape[0]
    return map_coordinates(det[..., ch], [((v2 + shift + o) / metres * n) % n, ((u2 + shift * 1.3 + o) / metres * n) % n], order=1, mode='wrap')


fine = photo(0, 2.2)
chips = photo(1, 2.6)
grime = photo(2, 5.0, 1.7)
wp = pos + (P[:, None] * np.array([13.1, 7.3, 5.9]))
broad = fbm(wp, 0.7, 4, 1)
mid = fbm(wp, 3.0, 4, 2)
speck = fbm(wp, 14.0, 3, 3)
streak = fbm(wp * [7.0, 0.45, 7.0], 1.0, 4, 4)
scratch = fbm(np.c_[wp[:, 0] * 0.8 + wp[:, 1] * 0.6, wp[:, 1] * 0.8 - wp[:, 0] * 0.6, wp[:, 2]] * [0.6, 18, 18], 1.0, 2, 5)
print(f'noise {time.time() - t0:.0f}s', flush=True)

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (np.asarray(b) - a) * (t[:, None] if np.ndim(a) == 2 else t)

spec = [MAN['materials']['glow' if m.startswith('glow') else m] for m in MATS]
col = np.array([s['color'] for s in spec])[M]
rough = np.array([s['rough'] for s in spec])[M]
metal = np.array([s['metal'] for s in spec])[M]
is_ = lambda *ms: np.isin(M, [MATS.index(m) for m in ms])
paint = is_('armor', 'accent', 'bone', 'hazard', 'dark', *MAN.get('paints', []))
bare = is_('frame', 'steel', 'brass')
chrome, rubber = is_('chrome'), is_('rubber')
glow = M >= MATS.index('glow_' + MAN['glows'][0])
glass = is_('glass') | glow
texel = 1 / S

# height of each texel over the ground in the standing pose, for dust and soot
sys.path.insert(0, str(Path(__file__).parent))
from kin import assembly
rest = {}
if KIT:
    from kitspec import assemble
    pieces = assemble({}, {}, t=(0, MAN['body']['stand'], 0)) + [(n, n, np.eye(3), np.array([0, 12.0, 0])) for n in MAN['foes']]
else:
    pieces = assembly(MAN, {}, (0, MAN['body']['stand'], 0))
for shape, _, R, t in pieces:
    rest.setdefault(shape, (R, t))
RR = np.array([rest[n][0] for n in NAMES])
TT = np.array([rest[n][1] for n in NAMES])
world = np.einsum('nij,nj->ni', RR[P], pos) + TT[P]

# ---- panel seams and rivets on painted plate
big = np.array([0 if ('_' in n or n.startswith(('finger', 'tip', 'thumb', 'head', 'visor', 'hand'))) else 1 for n in NAMES])[P]
seam, pid, rivet = panels(np.c_[u2 + shift, v2 + shift, P * 8 + D], 1.5, 11)
plate = (is_('armor', 'dark', 'bone', *MAN.get('paints', [])) & (big > 0)).astype(float) * ss(0.06, 0.14, d_out) * ss(0.03, 0.1, d_in)
sw = np.maximum(0.011, texel * 0.8)
groove = (1 - ss(sw * 0.5, sw * 1.6, seam)) * plate
lip = ss(sw, sw * 1.8, seam) * (1 - ss(sw * 1.8, sw * 3.2, seam)) * plate
rr = np.maximum(0.022, texel * 1.5)
riv = (1 - ss(rr * 0.5, rr * 1.1, rivet)) * plate
height = -groove * 0.008 + riv * 0.008 + lip * 0.0015
col *= (1 + (pid - 0.5) * 0.14 * plate)[:, None]
rough += (pid - 0.5) * 0.12 * plate

# ---- hazard stripes
hz = is_('hazard')
band = ((pos[:, 0] + pos[:, 1] + pos[:, 2]) / 0.28) % 1.0 < 0.5
col[hz & band] = [0.02, 0.02, 0.02]


# ---- stencils
def stencil(text, px=160):
    try:
        font = ImageFont.load_default(size=px)
    except TypeError:
        font = ImageFont.load_default()
    box = font.getbbox(text)
    im = Image.new('L', (box[2] - box[0] + 20, box[3] - box[1] + 20))
    ImageDraw.Draw(im).text((10 - box[0], 10 - box[1]), text, fill=255, font=font, stroke_width=max(1, px // 40), stroke_fill=255)
    a = np.asarray(im, float) / 255
    for k in range(1, 4):  # stencil bridges
        a[:, int(a.shape[1] * k / 4):int(a.shape[1] * k / 4) + max(2, px // 30)] *= 0.0
    return a


def mark(part, text, centre, right, up, facing, tall, color):
    """Project a stencil onto the painted faces of one part."""
    img = stencil(text)
    wide = tall * img.shape[1] / img.shape[0]
    sel = np.nonzero((P == NAMES.index(part)) & paint)[0]
    rel = pos[sel] - centre
    a, b = rel @ right / wide + 0.5, 0.5 - rel @ up / tall
    ok = (a > 0) & (a < 1) & (b > 0) & (b < 1) & (nor[sel] @ facing > 0.5) & (np.abs(rel @ facing) < 1.2)
    sel, a, b = sel[ok], a[ok], b[ok]
    v = map_coordinates(img, [b * (img.shape[0] - 1), a * (img.shape[1] - 1)], order=1)
    v = v * ss(0.25, 0.5, mid[sel] + 0.25 * (fine[sel] - 0.35) + 0.12)
    col[sel] = mix(col[sel], np.array(color), v * 0.9)


A = lambda *v: np.array(v, float)
white, ink = (0.62, 0.6, 0.55), (0.03, 0.03, 0.03)
for mk in MAN.get('marks', []):
    mark(mk['part'], mk['text'], A(*mk['at']), A(*mk['right']), A(*mk['up']), A(*mk['facing']), mk['tall'], white if mk['ink'] == 'white' else ink)
for s, sx in (() if KIT else (('L', 1), ('R', -1))):
    mark('pauldron' + s, '09', A(sx * 3.05, -1.55, 0), A(0, 0, -sx), A(0, 1, 0), A(sx, 0, 0), 0.75, white)
    mark('shin' + s, '09' if sx > 0 else 'IW', A(0, -2.6, 1.6), A(1, 0, 0), A(0, 1, 0), A(0, 0, 1), 0.42, white)
    mark('chest', '09' if sx > 0 else 'IW', A(sx * 2.55, 3.65, 4.1), A(1, 0, 0), A(0, 1, 0), A(0, 0, 1), 0.5, ink)
    mark('tasset' + s, 'R' if sx < 0 else 'L', A(sx * 0.5, -0.8, 0), A(0, 0, -sx), A(0, 1, 0), A(sx, 0, 0), 0.45, white)

# ---- paint variation and chipping
pv = paint.astype(float)
col *= np.where(paint, 0.82 + 0.36 * broad + 0.3 * (fine - 0.35), 1)[:, None]
rough += np.where(paint, (grime - 0.45) * 0.25 + (mid - 0.5) * 0.15, 0)
edge = 1 - ss(0.0, 0.09, d_out)
wearfield = edge * 0.75 + (chips - 0.5) * 0.7 + (mid - 0.5) * 0.9 + (speck - 0.5) * 0.8 + lip * 0.25
chip = ss(0.52, 0.6, wearfield) * pv
primer = ss(0.42, 0.5, wearfield) * pv * (1 - chip)
scr = ss(0.70, 0.74, scratch) * ss(0.5, 0.65, mid) * pv
col = mix(col, (0.09, 0.05, 0.035), primer * 0.7)
steel = np.array([0.42, 0.41, 0.40])
col = mix(col, steel * (0.7 + 0.5 * speck[:, None]), np.maximum(chip, scr * 0.6))
metal = mix(metal, 1.0, np.maximum(chip, scr * 0.6))
rough = mix(rough, 0.36, np.maximum(chip, scr * 0.6))
height -= chip * 0.004 + scr * 0.002

# ---- bare metal
bv = bare.astype(float)
col *= np.where(bare, 0.75 + 0.5 * mid + 0.3 * (fine - 0.35), 1)[:, None]
col = mix(col, (0.5, 0.5, 0.5), edge * is_('frame') * ss(0.3, 0.6, speck) * 0.7)
rough += bv * ((grime - 0.45) * 0.25 + (speck - 0.5) * 0.15)
rough += chrome * (0.04 + 0.12 * ss(0.55, 0.8, streak))

# ---- rust runs, grime, soot, dust
live = (~glass & ~chrome).astype(float)
cav = np.clip((1 - ao_n) * 1.3 + (1 - ss(0, 0.08, d_in)) * 0.4, 0, 1)
rust = ss(0.55, 0.75, streak * 0.6 + cav * 0.35 + (chips - 0.5) * 0.3 + (broad - 0.5) * 0.6) * live * ~rubber * 0.75
col = mix(col, (0.16, 0.06, 0.022), rust)
metal = mix(metal, 0.0, rust)
rough = mix(rough, 0.8, rust)
dirt = np.clip(cav * 0.8 + (grime - 0.5) * 0.8 + ss(0.5, 0.8, streak) * 0.35, 0, 1) * live
col = mix(col, (0.035, 0.03, 0.025), dirt * 0.65)
metal *= 1 - dirt * 0.6
rough = mix(rough, 0.7, dirt * 0.6)
soot = ss(0.52, 0.72, fbm(world, 0.35, 4, 8)) * live
col = mix(col, (0.015, 0.014, 0.013), soot * 0.6)
rough = mix(rough, 0.75, soot * 0.6)
metal *= 1 - soot * 0.7
dust = np.clip(ss(5.0, 0.5, world[:, 1] + (mid - 0.5) * 4) * 0.8 + ss(0.6, 0.95, nor[:, 1]) * 0.25 * broad, 0, 1) * live
col = mix(col, (0.13, 0.115, 0.1), dust * 0.6)
rough = mix(rough, 0.85, dust * 0.7)
metal *= 1 - dust * 0.8

col *= (1 - groove * 0.5)[:, None]
col *= (1 + riv * 0.25)[:, None]
height += (fine - 0.35) * 0.004 * live + (speck - 0.5) * 0.002 * live + rust * 0.003
ao = np.clip(0.25 + 0.75 * ao_n * (0.45 + 0.55 * ao_f), 0, 1) * (1 - groove * 0.4)
ao[glass] = 1
rough = np.clip(rough, 0.05, 1)

# ---- assemble images
_, (iy, ix) = distance_transform_edt(~mask, return_indices=True)


def image(v):
    v = v.reshape(len(I), -1)
    im = np.zeros((SIZE, SIZE, v.shape[1]), np.float32)
    im[ys, xs] = v
    return im[iy, ix]


H = image(height)[..., 0]
Sc = image(S)[..., 0]
C = image(CH.astype(np.float32))[..., 0]
H = gaussian_filter(H, 0.6)
gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * 0.5 * Sc
gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * 0.5 * Sc
inner = (np.roll(C, 1, 0) == C) & (np.roll(C, -1, 0) == C) & (np.roll(C, 1, 1) == C) & (np.roll(C, -1, 1) == C)
gx, gy = gx * inner, gy * inner
# image rows run along +v of the chart; in the saved file v points down and glTF green points up the image
nrm = np.stack([-gx, gy, np.ones_like(gx)], -1)
nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)

srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)
out = CACHE / 'tex'
out.mkdir(exist_ok=True)
save = lambda a, n, q: Image.fromarray(np.clip(np.rint(a * 255), 0, 255).astype(np.uint8)).save(out / n, quality=q, method=4)
save(srgb(np.clip(image(col), 0, 1)), 'color.webp', 90)
save(image(np.c_[ao, rough, np.clip(metal, 0, 1)]), 'orm.webp', 90)
save(nrm * 0.5 + 0.5, 'normal.webp', 92)
print(f'painted in {time.time() - t0:.0f}s', {f.name: f.stat().st_size // 1024 for f in out.iterdir()})
