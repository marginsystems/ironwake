"""Arm parts, modelled for the left arm (+X outward, palm facing -X)."""
import math
import numpy as np
from kit import Part, rect, chamfer2, sec, armor, arc, shell_pts, crown, panel, greeble, fins, body
from common import M, B, L, RAMS, X, Y, Z
from leg import drive, rocker, guard, pair
from clear import carve, ram_tools

U, F = B['upper'], B['fore']
E = M['elbow']


def shoulder():
    p = Part('shoulderL')
    p.cyl('frame', (-0.72, 0, 0), X, 0.82, 0.3, ch=0.05)
    for s in (1, -1):
        p.top('frame', [(-0.7, s * 0.3), (-0.7, s * 0.78), (0.22, s * 0.78), (0.38, s * 0.6), (-0.45, s * 0.54)], -0.4, 0.4, bevel=0.04)
        p.cyl('frame', (0, 0, s * 0.69), Z, 0.42, 0.2, ch=0.03)
        p.cyl('steel', (0, 0, s * 0.82), Z, 0.27, 0.08, ch=0.02)
        p.bolts((0, 0, s * 0.79), (0, 0, s), 0.35, 8, 0.03)
    return p


def lift():
    p = Part('liftL')
    p.cyl('steel', (0, 0, 0), Z, 0.38, 1.08, ch=0.03)
    p.hull('frame', [(-0.1, sec(0.34, 0.48, 0.48, 0.1)), (-0.7, sec(0.46, 0.46, 0.46, 0.12))])
    p.cyl('frame', (0, -0.8, 0), Y, 0.62, 0.22, ch=0.03)
    p.ball('dark', (0.25, 0.05, 0), 0.5)
    return p


def arm():
    p = Part('armL')
    drive(p, Part('tmp'), E, U, 0.72, 0.25, 0.44)
    p.cyl('steel', (0, -0.99, 0), Y, 0.58, 0.12, ch=0.02)
    p.hull('frame', [(-1.05, sec(0.45, 0.48, 0.45, 0.12)), (-3.0, sec(0.44, 0.4, 0.36, 0.1))])
    r = RAMS['tricepsL']
    q = np.array(r['pa'])
    p.clevis('frame', q, q + [0, 0.05, 0.45], r['radius'])
    body(p, 'armor', [(-1.1, 0.72, 0.78, -0.4, 0.25, 0.1), (-1.6, 0.88, 0.9, -0.45, 0.3, 0.15), (-2.4, 0.82, 0.75, -0.42, 0.3, 0.1), (-2.8, 0.7, 0.5, -0.38, 0.2, 0.05)])
    panel(p, 'dark', [(-0.45, 0.6), (0.5, 0.5), (0.55, -0.5), (-0.4, -0.6)], (0.85, -2.05, 0.15), X, 0.08, 0.08)
    p.strip('arms', (1.02, -1.7, 0.15), (1.02, -2.4, 0.15), X, 0.07)
    for s in (1, -1):
        p.pipe('rubber', [(s * 0.35, -1.1, -0.45), (s * 0.5, -1.8, -0.68), (s * 0.48, -2.6, -0.64), (s * 0.38, -3.0, -0.4)], 0.07)
    return carve(p, ram_tools('armL'))


def elbow():
    p, q, u, n = rocker('elbow', E, 0.72, 'elbowL', [0.0], 0.2, 0.6)
    guard(p, q, u, n, 0.8, 0.95, (-0.4, 0.4), 0.55, 0.9, 'dark', 0.5)
    return p


def fore():
    p = Part('foreL')
    drive(Part('tmp'), p, E, U, 0.72, 0.25, 0.44)
    p.hull('frame', [(-0.15, sec(0.24, 0.3, 0.3, 0.06)), (-0.75, sec(0.25, 0.4, 0.4, 0.06)), (-1.0, sec(0.5, 0.5, 0.5, 0.1)), (-3.4, sec(0.45, 0.45, 0.45, 0.1))])
    body(p, 'armor', [(-1.0, 0.8, 0.6, -0.85, 0.3, 0.05), (-1.6, 1.05, 0.95, -1.1, 0.38, 0.15, 0.1), (-2.8, 1.0, 0.95, -1.05, 0.36, 0.15, 0.08),
                      (-3.4, 0.85, 0.85, -0.9, 0.3, 0.1)], bevel=0.08)
    with p.at((1.1, -2.2, -0.05), face=X):
        crown(p, 'dark', chamfer2([(-0.85, 1.3), (0.6, 1.0), (0.8, -0.9), (0.2, -1.35), (-0.8, -1.1)], 0.1), 0.2, 0.15)
        crown(p, 'bone', chamfer2([(-0.55, 0.85), (0.4, 0.65), (0.5, 0.0), (-0.55, 0.1)], 0.06), 0.38, 0.06)
        crown(p, 'accent', [(-0.55, -0.05), (0.5, -0.15), (0.52, -0.35), (-0.55, -0.25)], 0.37, 0.03, 0.05)
        p.strip('arms', (-0.4, -0.7, 0.36), (0.35, -0.75, 0.36), Z, 0.08)
    p.strip('arms', (-0.35, -1.7, 1.12), (-0.35, -2.8, 1.07), Z, 0.07)
    p.grille((0.1, -2.2, -1.08), (0, 0, -1), 0.9, 1.0, 7)
    greeble(p, (-0.95, -2.2, 0), (-1, 0, 0), 0.9, 1.1, 21, 8, depth=0.08)
    p.cyl('frame', (0, -3.42, 0), Y, 0.6, 0.14, ch=0.03)
    return p


def wrist():
    p = Part('wristL')
    p.cyl('steel', (0, 0.36, 0), Y, 0.5, 0.12, ch=0.02)
    for s in (1, -1):
        p.slab('frame', [(-0.32, 0.32), (0.32, 0.32), (0.32, -0.1), (0.16, -0.32), (-0.16, -0.32), (-0.32, -0.1)], *pair(s, 0.44, 0.6), bevel=0.02)
    p.box('frame', (0, 0.32, 0), (0.64, 0.1, 1.2), bevel=0.02)
    return p


def hand():
    p = Part('handL')
    p.cyl('steel', (0, 0, 0), Z, 0.26, 0.84, ch=0.02)
    p.box('frame', (0, -0.38, 0), (0.44, 0.55, 0.75), bevel=0.03)
    p.box('frame', (0.05, -1.12, 0), (0.66, 1.1, 1.72), bevel=0.06)
    with p.at((0.36, -1.15, 0), face=X):
        crown(p, 'armor', chamfer2([(-0.85, 0.65), (0.85, 0.65), (0.95, -0.7), (-0.95, -0.7)], 0.12), 0.15, 0.12)
        crown(p, 'dark', chamfer2([(-0.5, 0.35), (0.5, 0.35), (0.55, -0.35), (-0.55, -0.35)], 0.08), 0.3, 0.04)
    p.side('rubber', rect(1.45, 0.85, 0.1, 0, -1.12), -0.35, -0.27, bevel=0.02)
    for z in (-0.58, 0, 0.58):
        p.box('steel', (0.45, -1.95, z), (0.34, 0.32, 0.48), bevel=0.06)
    p.cyl('frame', (-0.25, -0.85, 0.95), X, 0.22, 0.42, ch=0.02)
    return p


def finger():
    p = Part('fingerL')
    p.cyl('steel', (0, 0, 0), Z, 0.19, 0.44, ch=0.02)
    p.box('frame', (0, -0.4, 0), (0.34, 0.7, 0.4), bevel=0.03)
    p.box('armor', (0.19, -0.42, 0), (0.16, 0.64, 0.5), bevel=0.04)
    return p


def tip():
    p = Part('tipL')
    p.cyl('steel', (0, 0, 0), Z, 0.17, 0.42, ch=0.02)
    p.slab('frame', [(-0.17, -0.05), (0.17, -0.05), (0.16, -0.62), (0.0, -0.82), (-0.17, -0.68)], -0.19, 0.19, bevel=0.03)
    p.box('dark', (0.19, -0.34, 0), (0.12, 0.52, 0.46), bevel=0.03)
    return p


def thumb():
    p = Part('thumbL')
    p.box('frame', (-0.05, -0.45, 0.12), (0.36, 0.8, 0.38), bevel=0.04)
    p.box('armor', (-0.08, -1.08, 0.12), (0.34, 0.6, 0.36), bevel=0.05)
    p.cyl('steel', (-0.05, -0.82, 0.12), X, 0.17, 0.4, ch=0.02)
    return p


def cowl():
    p = Part('cowlL')
    p.tube('frame', (-0.98, 0, 0), X, 1.1, 0.88, 0.16, ch=0.02)
    for s in (1, -1):
        p.beam('frame', (-0.98, 0.95, s * 0.4), (-0.6, 1.5, s * 0.85), 0.18, 0.22)
        p.cyl('steel', (-0.6, 1.5, s * 0.9), Z, 0.17, 0.2, ch=0.02)
    return p


def pauldron():
    p = Part('pauldronL')
    # origin at the hinge; the shoulder centre is at (0.6, -1.5, 0)
    c = np.array([0.6, -1.5])
    with p.tagged('mount'):
        p.cyl('steel', (0, 0, 0), Z, 0.11, 1.6, ch=0)

    def band(mat, outer, inner, depth, taper=0.9, drop=0.2, lip=0.3):
        """Angular shell lofted along z. Outlines are relative to the shoulder centre."""
        prof = np.array(list(outer) + list(inner)[::-1], float)
        mid = np.array([0.3, 0.3])
        f = lambda k, d: [tuple(c + mid + (q - mid) * k - [d, d * 0.6]) for q in prof]
        p.hull(mat, [(-depth, f(taper, drop)), (-depth + lip, f(1, 0)), (depth - lip, f(1, 0)), (depth, f(taper, drop))], 'z')

    def grow(pts, d):
        pts = np.array(pts, float)
        mid = np.array([0.2, 0.0])
        return [tuple(q + (q - mid) / np.linalg.norm(q - mid) * d) for q in pts]

    outer = [(2.35, -0.75), (2.5, 0.75), (1.75, 1.95), (0.3, 2.25), (-0.95, 1.95)]
    band('armor', outer, grow(outer, -0.42), 1.95)
    low = [(2.0, -1.55), (2.25, -0.6)]
    band('dark', low, grow(low, -0.3), 1.75, 0.92, 0.15)
    top = [(2.5, 0.95), (1.85, 2.05), (0.5, 2.33)]
    band('dark', grow(top, 0.08), grow(top, -0.15), 1.45, 0.95, 0.1, 0.15)
    stripe = [(2.47, 0.35), (2.51, 0.7)]
    band('accent', grow(stripe, 0.06), grow(stripe, -0.1), 1.6, 0.98, 0.05, 0.05)
    face = [(2.2, -0.65), (2.33, 0.7), (1.65, 1.8), (0.3, 2.08), (-0.85, 1.8), (-0.55, 0.75), (0.55, 0.55), (1.25, -0.1), (1.45, -0.75)]
    for s in (1, -1):
        with p.at((c[0] - 0.12, c[1] - 0.08, s * 1.9), face=(0, 0, s)):
            pts = [(x * s, y) for x, y in face]
            crown(p, 'armor', pts, 0.1, 0.14, 0.25)
            inner = [(1.95, 0.0), (2.0, 0.65), (1.5, 1.5), (0.35, 1.75), (-0.4, 1.58), (-0.25, 1.05), (0.7, 0.9), (1.5, 0.2)]
            crown(p, 'dark', [(x * s, y) for x, y in inner], 0.27, 0.04, 0.1)
            if s > 0:
                for a, b in (((1.82, 0.25), (1.84, 0.62)), ((1.72, 0.85), (1.42, 1.33)), ((1.15, 1.43), (0.45, 1.58))):
                    p.strip('shoulders', (*a, 0.31), (*b, 0.31), Z, 0.08, 0.04)
            for x, y in ((2.05, -0.45), (2.15, 0.2), (0.9, 1.95), (-0.6, 1.7)):
                p.bolt((x * s, y, 0.24), Z, 0.045)
    p.grille((1.2, -0.6, -2.2), (0, 0, -1), 0.8, 0.5, 4, glow='glow_vents')
    p.side('dark', chamfer2([(-1.6, 0.55), (1.2, 0.7), (0.3, 1.15), (-1.8, 1.5)], 0.06), 0.75, 1.0, bevel=0.04)
    p.cyl('frame', (0.87, 1.5, -1.5), Y, 0.15, 0.12)
    p.cyl('glow_beacon', (0.87, 1.64, -1.5), Y, 0.11, 0.18, ch=0.03)
    with p.tagged('detail'):
        for z in (-1.2, -0.6, 0, 0.6, 1.2):
            p.bolt((c[0] + 2.42, c[1] - 0.3, z), X, 0.05)
    for s in (1, -1):
        p.beam('frame', (0, 0, s * 0.6), (0.9, 0.4, s * 0.6), 0.18, 0.2)
    return p
