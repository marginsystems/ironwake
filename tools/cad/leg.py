"""Leg parts, modelled for the left leg (+X outward), and the four-bar joint shared with the elbow."""
import math
import numpy as np
from kit import Part, rect, chamfer2, sec, armor, arc, shell_pts, link_pts, crown, panel, greeble, fins, body, facet
from common import M, B, L, RAMS, X, Y, Z
from clear import GAP, carve, ram_tools, sweep

T, S, A = B['thigh'], B['shin'], B['ankle']
K = M['knee']
pair = lambda s, a, b: sorted((s * a, s * b))


def drive(up, low, g, length, k, tongue, cheek):
    """Cheeks on the upper link; tongue, shaft and outboard cranks on the lower link."""
    c0, c1, _ = g['planes']
    flip = -g['branch']
    P = np.array([g['P'][1], -length + g['P'][0]])
    Sx = np.array([g['S'][1], g['S'][0]])
    w = (c1 - c0) * 0.36
    rk = 0.5 * k
    for s in (1, -1):
        outline = [(0.62 * k * flip, -length + 1.5 * k), (0.5 * k * flip, -length + 0.1)] + \
            [(rk * math.sin(a) * flip, -length - rk * math.cos(a)) for a in np.linspace(1.3, -1.3, 11)] + \
            [(-0.42 * k * flip, -length + 0.5 * k), (-0.45 * k * flip, -length + 1.5 * k)]
        up.side('frame', outline, *pair(s, tongue + 0.04, cheek), bevel=0.03)
        with up.tagged('mount'):
            up.cyl('steel', (s * (cheek + 0.01), P[1], P[0]), X, 0.2 * k, 0.04, ch=0)
        low.side('steel', link_pts((0, 0), Sx, 0.3 * k, 0.15 * k, 9), *pair(s, c0 - w, c0 + w), bevel=0.015)
        with low.tagged('mount'):
            low.cyl('frame', (s * ((tongue + cheek) / 2 + 0.06), 0, 0), X, 0.2 * k, cheek - tongue + 0.14, ch=0)
            low.cyl('brass', (s * (c0 + c1) / 2, Sx[1], Sx[0]), X, 0.07 * k, c1 - c0 + 0.14, ch=0)
    low.cyl('frame', (0, 0, 0), X, 0.46 * k, 2 * tongue, ch=0.04)
    with low.tagged('detail'):
        for x in (-0.5, 0, 0.5):
            low.tube('steel', (x * tongue, 0, 0), X, 0.49 * k, 0.44 * k, 0.06 * k)


def rocker(name, g, k, link, rams_x, r, hub=0.8):
    p = Part(name)
    _, c1, c2 = g['planes']
    slot = 0.05 * (1 if k > 0.9 else 0.8) + GAP
    d = L[link]['drive']['rocker']
    q = np.array([d[2], d[1]])
    w = (c2 - c1) * 0.36
    for s in (1, -1):
        p.side('dark', link_pts((0, 0), q, 0.26 * k, 0.18 * k, 9), *pair(s, c2 - w, c2 + w), bevel=0.02)
        with p.tagged('mount'):
            p.cyl('steel', (s * (c2 - 0.2 * k), 0, 0), X, 0.11 * k, 0.5 * k + 0.1, ch=0.01)
        with p.tagged('detail'):
            p.cyl('steel', (s * (c2 + w + 0.02), 0, 0), X, 0.16 * k, 0.05, ch=0.01)
            p.bolts((s * (c2 + w), 0, 0), (s, 0, 0), 0.21 * k, 6, 0.025 * k + 0.01)
    with p.tagged('mount'):
        p.cyl('steel', (0, q[1], q[0]), X, r * 0.36, 2 * c2, ch=0)
    gaps = sorted([(x - r * 0.62 - GAP, x + r * 0.62 + GAP) for x in rams_x] + [(s * c1 - slot, s * c1 + slot) for s in (1, -1)])
    edges = [-c2 + w] + [e for g_ in gaps for e in g_] + [c2 - w]
    for a, b in zip(edges[::2], edges[1::2]):
        if b - a > 0.02:
            p.cyl('frame', ((a + b) / 2, q[1], q[0]), X, r * hub, b - a, ch=0.01)
    u = q / np.linalg.norm(q)
    n = np.array([-u[1], u[0]])
    if n[1] < 0:
        n = -n
    return p, q, u, n


def guard(p, q, u, n, k, half, mounts, top, low, trim, ahead=0.3):
    """A faceted shield carried ahead of the rocker's cross shaft."""
    c = q + u * ahead * k
    prof = [(top, -0.15), (top * 0.55, 0.3), (-low * 0.55, 0.3), (-low, -0.02), (-low * 0.95, -0.22), (-low * 0.5, 0.08), (top * 0.45, 0.08), (top * 0.9, -0.3)]

    def sect(scale, back):
        return [tuple(c + (n * a * scale + u * (b - back)) * k) for a, b in prof]
    rows = [(-half, sect(0.72, 0.32)), (-half * 0.5, sect(1.0, 0.0)), (half * 0.5, sect(1.0, 0.0)), (half, sect(0.72, 0.32))]
    p.hull('armor', rows, 'x')
    mid = c + (u * 0.28 - n * 0.15) * k
    nrm = (0, u[1], u[0])
    upv = (0, n[1], n[0])
    panel(p, trim, [(-half * 0.4, 0.3 * k), (half * 0.4, 0.3 * k), (half * 0.3, -0.45 * k), (0, -0.6 * k), (-half * 0.3, -0.45 * k)],
          (0, mid[1], mid[0]), nrm, 0.06 * k, 0.08 * k, up=upv)
    for x in mounts:
        a = c + (u * 0.12 - n * 0.2) * k
        p.beam('frame', (x, q[1], q[0]), (x, a[1], a[0]), 0.14 * k + 0.02, 0.2 * k, up=(1, 0, 0))
    return c


def hip():
    p = Part('hipL')
    p.cyl('frame', (-0.78, 0, 0), X, 0.86, 0.3, ch=0.05)
    p.cyl('steel', (-0.6, 0, 0), X, 0.62, 0.1, ch=0.02)
    for s in (1, -1):
        p.top('frame', [(-0.75, s * 0.3), (-0.75, s * 0.85), (0.25, s * 0.85), (0.4, s * 0.64), (-0.5, s * 0.58)], -0.45, 0.45, bevel=0.04)
        p.cyl('frame', (0, 0, s * 0.75), Z, 0.47, 0.22, ch=0.04)
        p.cyl('steel', (0, 0, s * 0.89), Z, 0.3, 0.08, ch=0.02)
        p.bolts((0, 0, s * 0.86), (0, 0, s), 0.39, 8, 0.035)
        p.beam('frame', (-0.6, 0.5, s * 0.75), (1.25, 0.75, s * 0.75), 0.18, 0.22)
        p.cyl('steel', (1.25, 0.75, s * 0.8), Z, 0.15, 0.2, ch=0.02)
    p.box('frame', (-0.62, 0.55, 0), (0.3, 0.4, 1.6))
    return p


def tasset():
    p = Part('tassetL')
    with p.tagged('mount'):
        p.cyl('steel', (0, 0, 0), Z, 0.1, 1.4, ch=0)
    with p.at((0.05, -1.3, 0), face=(1, 0.12, 0)):
        o = [(-1.0, 1.45), (1.0, 1.45), (1.35, 0.6), (1.2, -1.0), (0.5, -1.6), (-0.7, -1.5), (-1.3, -0.6)]
        crown(p, 'armor', chamfer2(o, 0.12), 0.2, 0.2, 0.2)
        crown(p, 'dark', chamfer2([(-0.7, 0.9), (0.7, 0.9), (0.85, 0.2), (-0.85, 0.0)], 0.08), 0.44, 0.06)
        crown(p, 'accent', [(-0.85, -0.15), (0.85, 0.05), (0.83, -0.15), (-0.83, -0.35)], 0.43, 0.03, 0.05)
        p.strip('legs', (-0.5, -1.0, 0.41), (0.4, -1.05, 0.41), Z, 0.07)
        for x, y in ((-0.85, 1.25), (0.85, 1.25), (1.1, 0.5), (-1.1, -0.5)):
            p.bolt((x, y, 0.27), Z, 0.05)
    for s in (1, -1):
        p.box('frame', (0.05, -0.15, s * 0.5), (0.2, 0.4, 0.2), bevel=0.02)
    return p


def yoke():
    p = Part('yokeL')
    p.cyl('steel', (0, 0, 0), Z, 0.42, 1.16, ch=0.04)
    p.hull('frame', [(-0.1, sec(0.38, 0.52, 0.52, 0.1)), (-0.75, sec(0.52, 0.52, 0.52, 0.15))])
    p.cyl('frame', (0, -0.85, 0), Y, 0.7, 0.24, ch=0.04)
    p.bolts((0, -0.73, 0), Y, 0.62, 12, 0.035)
    return p


def thigh():
    p = Part('thighL')
    drive(p, Part('tmp'), K, T, 1.0, 0.34, 0.6)
    p.cyl('steel', (0, -1.06, 0), Y, 0.66, 0.14, ch=0.03)
    with p.tagged('detail'):
        p.gear('brass', (0, -1.06, 0), Y, 0.72, 36, 0.08, ri=0.64)
    p.hull('frame', [(-1.12, sec(0.58, 0.62, 0.62, 0.15)), (-2.9, sec(0.6, 0.55, 0.45, 0.12))])
    cy, cz = -T + K['C'][0], K['C'][1]
    for s in (1, -1):
        p.clevis('frame', (s * 0.3, cy, cz), (s * 0.3, cy + 0.05, 0.5), 0.21)
    p.box('frame', (0, cy + 0.05, 0.62), (1.2, 0.5, 0.3))
    # cowl over the ram heads
    body(p, 'armor', [(-0.85, 0.7, 1.3, 0.85, 0.15, 0.1), (-1.3, 0.95, 1.62, 1.36, 0.08, 0.15), (-2.3, 0.95, 1.7, 1.45, 0.08, 0.15)], bevel=0.04)
    panel(p, 'dark', [(-0.5, 0.4), (0.5, 0.4), (0.4, -0.4), (-0.4, -0.4)], (0, -1.8, 1.8), (0, 0.08, 1), 0.05, 0.06)
    for s in (1, -1):
        p.beam('frame', (s * 0.7, -1.3, 0.6), (s * 0.7, -1.6, 1.5), 0.12, 0.35, up=(1, 0, 0))
        o = [(-0.8, -1.15), (0.9, -1.15), (1.45, -1.5), (1.45, -2.25), (0.8, -2.6), (0.3, -2.95), (-0.3, -2.9), (-0.9, -2.2)]
        p.side('armor', chamfer2(o, 0.1), *pair(s, 0.68, 1.08), bevel=0.1)
        p.box('frame', (s * 0.64, -2.1, 0), (0.2, 1.2, 0.8), bevel=0.02)
    panel(p, 'dark', [(-0.6, 0.7), (0.7, 0.6), (0.75, -0.3), (0.2, -0.8), (-0.6, -0.6)], (1.06, -2.1, 0.0), X, 0.06, 0.08)
    greeble(p, (1.2, -2.0, -0.1), X, 0.7, 0.6, 11, 7, depth=0.08)
    p.strip('legs', (1.09, -1.45, 1.15), (1.09, -2.2, 1.15), X, 0.07)
    body(p, 'dark', [(-1.2, 0.7, -0.6, -1.05, 0.15), (-2.0, 0.72, -0.55, -1.05, 0.15), (-2.6, 0.55, -0.45, -0.62, 0.08)])
    p.grille((0, -1.6, -1.06), (0, 0, -1), 0.8, 0.6, 5)
    for s in (1, -1):
        p.pipe('rubber', [(s * 0.5, -1.15, -0.6), (s * 0.7, -1.8, -1.1), (s * 0.68, -2.4, -0.85), (s * 0.5, -2.9, -0.45)], 0.08)
    return carve(p, ram_tools('thighL'))


def knee_rocker():
    p, q, u, n = rocker('rocker', K, 1.0, 'rockerL', [-0.3, 0.3], 0.21)
    guard(p, q, u, n, 1.0, 1.3, (-0.64, 0.64), 0.7, 1.45, 'dark')
    return p


def shin():
    p = Part('shinL')
    drive(Part('tmp'), p, K, T, 1.0, 0.34, 0.6)
    p.hull('frame', [(-0.2, sec(0.33, 0.42, 0.42, 0.08)), (-1.0, sec(0.34, 0.55, 0.45, 0.08)), (-1.3, sec(0.65, 0.65, 0.55, 0.12)), (-3.3, sec(0.55, 0.55, 0.55, 0.12))])
    for s in (1, -1):
        p.side('frame', [(-0.5, -3.2), (0.5, -3.2)] + arc(0.45, 0.3, -math.pi - 0.3, 11, (0, -S)), *pair(s, 0.54, 0.76), bevel=0.03)
        p.cyl('steel', (s * 0.79, -S, 0), X, 0.32, 0.08, ch=0.02)
        p.bolts((s * 0.83, -S, 0), (s, 0, 0), 0.24, 8, 0.03)
    p.box('frame', (0, -3.3, 0), (1.52, 0.3, 1.0))
    r = RAMS['calfLo']
    _, cy, cz = r['pa']
    p.box('frame', (0, cy, -0.85), (1.7, 0.4, 0.6))
    for s in (1, -1):
        p.clevis('frame', (s * 0.55, cy, cz), (s * 0.55, cy + 0.15, -1.0), r['radius'])
    # greave
    body(p, 'armor', [(-0.95, 0.85, 1.05, 0.2, 0.3, 0.2), (-1.5, 1.18, 1.25, -0.7, 0.45, 0.3), (-2.8, 1.12, 1.15, -0.75, 0.45, 0.28),
                      (-3.5, 1.22, 1.15, -0.75, 0.4, 0.2), (-3.95, 1.3, 1.2, -0.6, 0.4, 0.15)], bevel=0.08)
    body(p, 'dark', [(-1.6, 0.5, 1.62, 1.2, 0.12, 0.1), (-3.5, 0.55, 1.45, 1.1, 0.12, 0.1)], bevel=0.03)
    body(p, 'frame', [(-0.9, 0.5, 0.7, 0.0, 0.15), (-1.3, 0.85, 0.9, -0.4, 0.2)])
    body(p, 'dark', [(-3.5, 1.27, 1.24, 0.2, 0.4, 0.22), (-3.78, 1.32, 1.26, 0.2, 0.4, 0.2)], bevel=0.03)
    for s in (1, -1):
        p.strip('legs', (s * 0.955, -1.8, 1.02), (s * 0.975, -3.3, 0.95), (s * 1.0, 0, 1), 0.07)
        with p.at((s * 1.12, -2.85, 0.1), face=(s, 0, 0)):
            crown(p, 'dark' if s < 0 else 'bone', chamfer2([(-0.6, 0.6), (0.6, 0.75), (0.7, -0.5), (0, -0.75), (-0.6, -0.5)], 0.08), 0.12, 0.1)
            if s > 0:
                crown(p, 'accent', [(-0.45, 0.3), (0.45, 0.4), (0.47, 0.15), (-0.45, 0.05)], 0.23, 0.02, 0.05)
    p.grille((1.15, -2.0, -0.2), X, 0.8, 0.5, 5, glow='glow_vents')
    p.box('dark', (0, -2.6, -0.9), (0.4, 1.4, 0.4))
    for s in (1, -1):
        p.pipe('rubber', [(s * 0.15, -1.7, -1.1), (s * 0.2, -2.2, -1.25), (s * 0.18, -3.1, -1.2), (s * 0.2, -3.5, -0.7)], 0.06)

    def yoke_(q):
        q.box('x', (0, -0.2, 0), (1.04, 1.4, 1.64), bevel=0)
    return carve(p, ram_tools('shinL') + sweep('shinL', 'ankleL', yoke_, 11))


def ankle():
    p = Part('ankleL')
    p.cyl('steel', (0, 0, 0), X, 0.32, 0.98, ch=0.03)
    p.cyl('frame', (0, 0, 0), Z, 0.38, 0.84, ch=0.04)
    return p


def foot():
    p = Part('footL')
    ty, tz = B['toe'][1], B['toe'][2]
    g, h, w = -A, B['heel'], B['footHalf']
    for s in (1, -1):
        p.slab('frame', [(-0.45, -0.8), (0.45, -0.8)] + arc(0.4, 0.2, math.pi - 0.2, 9), *pair(s, 0.46, 0.68), bevel=0.03)
        p.cyl('steel', (0, 0, s * 0.71), Z, 0.28, 0.08, ch=0.02)
    sole = [(-1.1, h), (1.1, h), (w, -0.6), (w, tz - 0.35), (-w, tz - 0.35), (-w, -0.6)]
    p.top('rubber', chamfer2(sole, 0.1), g, g + 0.18, bevel=0.03)
    p.top('frame', chamfer2(sole, 0.1), g + 0.18, g + 0.65, bevel=0.05)
    body(p, 'armor', [(g + 0.62, w - 0.02, tz - 0.45, h + 0.05, 0.35), (g + 0.85, w - 0.2, tz - 0.8, h + 0.2, 0.35)], bevel=0.04)
    cr, tr = RAMS['calfLo'], RAMS['toeRamLo']
    for s in (1, -1):
        p.side('armor', chamfer2([(h + 0.2, g + 0.3), (tz - 0.5, g + 0.3), (tz - 0.9, g + 1.0), (-0.2, -0.2), (h + 0.5, g + 1.0)], 0.1), *pair(s, w - 0.2, w + 0.08), bevel=0.06)
        p.side('hazard', [(h + 0.7, g + 0.42), (0.9, g + 0.42), (0.8, g + 0.62), (h + 0.8, g + 0.62)], *pair(s, w + 0.07, w + 0.11), bevel=0.0)
        q = np.array(cr['pb']) * [s, 1, 1]
        p.clevis('frame', q, q + [0, -0.6, 0.05], cr['radius'])
        q = np.array(tr['pa']) * [s, 1, 1]
        p.clevis('frame', q, q + [0, -0.35, -0.05], tr['radius'])
        for x in (0.28, 1.18):
            p.lug('frame', (s * x, ty, tz), (s * x, ty, tz - 0.5), 0.24, 0.26)
    with p.tagged('mount'):
        p.cyl('steel', (0, ty, tz), X, 0.11, 2.7, ch=0)
    p.strip('legs', (-0.6, g + 0.42, h - 0.01), (0.6, g + 0.42, h - 0.01), (0, 0, -1), 0.07)
    return p


def toe():
    p = Part('toeL')
    g = -A - B['toe'][1]
    ln = B['tip'] - B['toe'][2]
    tr = RAMS['toeRamLo']
    for s in (1, -1):
        cx = s * 0.73
        o = [(cx - 0.7, 0.32), (cx + 0.7, 0.32), (cx + 0.66, ln - 0.35), (cx + 0.35, ln), (cx - 0.35, ln), (cx - 0.66, ln - 0.35)]
        p.top('rubber', o, g, g + 0.18, bevel=0.03)
        body(p, 'armor', [(g + 0.18, 0.68, ln, 0.3, 0.3, 0, cx), (g + 0.45, 0.66, ln - 0.08, 0.3, 0.3, 0, cx), (0.32, 0.55, 0.75, 0.3, 0.15, 0, cx)], bevel=0.04)
        p.lug('frame', (s * 0.73, 0, 0), (s * 0.73, 0, 0.5), 0.55, 0.26)
        q = np.array(tr['pb']) * [s, 1, 1]
        p.clevis('frame', q, q + [0, -0.3, 0.15], tr['radius'])
    return p
