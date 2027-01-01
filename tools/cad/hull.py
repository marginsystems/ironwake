"""Pelvis, waist, chest and head."""
import math
import numpy as np
from kit import Part, rect, chamfer2, armor, arc, shell_pts, crown, panel, greeble, body
from common import M, B, L, RAMS, X, Y, Z, at
from clear import GAP, carve, fixed, ram_tools

G = M['gear']
CORE = np.array(M['core'])
SHUT, HOOD = 1.08, 1.23



def ring(w, lo, hi, c, top=1.0):
    """Section in (x, y) for lofts along z."""
    c = min(c, w * 0.7, (hi - lo) * 0.4)
    t = w * top
    return np.array([(-w + c, lo), (w - c, lo), (w, lo + c), (w, (lo + hi) / 2), (t, hi - c), (t - c, hi), (-t + c, hi), (-t, hi - c),
                     (-w, (lo + hi) / 2), (-w, lo + c)])


def pelvis():
    p = Part('pelvis')
    hx, wy = B['hipX'], B['waist']
    body(p, 'frame', [(-1.0, 0.8, 0.8, -0.8, 0.25), (-0.3, 1.2, 1.2, -1.2, 0.3), (0.8, 1.25, 1.25, -1.25, 0.3)])
    p.cyl('frame', (0, wy - 0.42, 0), Y, 1.6, 0.3, ch=0.05)
    p.bolts((0, wy - 0.57, 0), (0, -1, 0), 1.48, 18, 0.05)

    def side():
        p.cyl('frame', (hx - 1.15, 0, 0), X, 1.0, 0.4, ch=0.06)
        p.tube('brass', (hx - 0.97, 0, 0), X, 0.95, 0.86, 0.06)
        p.tube('dark', (hx - 1.3, 0, 0), X, 1.12, 0.9, 0.2, ch=0.04)
    p.both(side)
    body(p, 'armor', [(-1.7, 0.4, 1.35, 0.7, 0.12, 0.1), (-0.6, 0.85, 1.8, 1.0, 0.2, 0.2), (0.75, 1.05, 1.85, 1.1, 0.2, 0.15)])
    panel(p, 'dark', [(-0.6, 0.55), (0.6, 0.55), (0.4, -0.6), (0, -0.85), (-0.4, -0.6)], (0, 0.0, 1.93), (0, -0.08, 1), 0.1, 0.1)
    p.strip('spine', (-0.3, 0.25, 2.14), (0.3, 0.25, 2.14), (0, -0.08, 1), 0.07)
    body(p, 'dark', [(-1.2, 0.6, -0.8, -1.4, 0.15), (0.0, 1.0, -1.1, -1.7, 0.2), (0.6, 1.05, -1.1, -1.6, 0.2)])
    pz = -(G['ring'] + G['pinion'])
    p.cyl('frame', (0, wy - 0.7, pz), Y, 0.32, 0.8, ch=0.04)
    p.box('frame', (0, wy - 0.75, pz + 0.45), (0.5, 0.45, 0.9))
    return p


def pinion():
    p = Part('pinion')
    p.gear('brass', (0, 0, 0), Y, G['pinion'], 12, 0.26, depth=0.1)
    p.cyl('steel', (0, 0.16, 0), Y, 0.14, 0.1)
    return p


def waist():
    p = Part('waist')
    p.gear('steel', (0, G['y'], 0), Y, G['ring'], G['teeth'], 0.26, depth=0.1, ri=1.3)
    p.cyl('frame', (0, 0.1, 0), Y, 1.55, 0.5, ch=0.05)
    c = B['chest']
    for s in (1, -1):
        p.slab('frame', [(-0.7, 0.3), (0.7, 0.3)] + arc(0.45, 0.2, math.pi - 0.2, 9, (0, c)), *sorted((s * 0.66, s * 0.95)), bevel=0.03)
    for s in 'LR':
        for n in ('back', 'gut'):
            r = RAMS[n + s]
            q = np.array(r['pa'])
            base = np.array([q[0] * 0.75, 0.1, q[2] * 0.6])
            foot = q + [0, -0.6, -np.sign(q[2]) * 0.1]
            p.beam('frame', base, foot, 0.45, 0.3)
            p.clevis('frame', q, foot, r['radius'])
    return carve(p, ram_tools('waist'))


def lean():
    p = Part('lean')
    p.cyl('steel', (0, 0, 0), Z, 0.38, 1.24, ch=0.03)
    p.cyl('frame', (0, 0, 0), X, 0.44, 1.4, ch=0.04)
    return p


def lame(i):
    p = Part(f'lame{i}')
    r = 1.45 + 0.17 * i
    a0 = math.radians(-32 + 22 * i)
    a1 = a0 + math.radians(27)
    am = (a0 + a1) / 2
    w = 0.95 + 0.1 * i
    for s in (1, -1):
        rows = []
        for x, k in ((0.0, 1.0), (w * 0.6, 0.97), (w, 0.88)):
            o = [((r * k + 0.06) * math.cos(a), (r * k + 0.06) * math.sin(a)) for a in (a0, am, a1)]
            o += [((r * k - 0.1) * math.cos(a), (r * k - 0.1) * math.sin(a)) for a in (a1, am, a0)]
            rows.append((s * x, o))
        p.hull('armor' if i != 1 else 'dark', rows, 'x')
        p.beam('frame', (s * 0.76, 0, 0), (s * 0.76, (r - 0.15) * math.sin(am), (r - 0.15) * math.cos(am)), 0.06, 0.2, up=(1, 0, 0))
    n = (0, math.sin(am), math.cos(am))
    p.strip('spine', (-0.35, (r + 0.07) * n[1], (r + 0.07) * n[2]), (0.35, (r + 0.07) * n[1], (r + 0.07) * n[2]), n, 0.06)
    return p


def chest():
    p = Part('chest')
    sx, sy, sz = B['shoulder']
    cx, cy, cz = CORE
    for s in (1, -1):
        p.side('frame', [(0.7, 1.2), (-0.7, 1.2)] + arc(0.52, math.pi - 0.2, 2 * math.pi + 0.2, 9), *sorted((s * 0.84, s * 1.12)), bevel=0.03)
        p.cyl('steel', (s * 1.15, 0, 0), X, 0.34, 0.08)
    body(p, 'frame', [(0.7, 1.3, 1.0, -1.1, 0.3), (1.5, 2.4, 1.8, -1.8, 0.4), (4.2, 3.0, 2.2, -2.0, 0.5), (5.0, 2.5, 1.8, -1.8, 0.4)])
    body(p, 'dark', [(0.85, 1.6, 1.9, -1.5, 0.4, 0.15), (1.6, 2.75, 2.45, -2.0, 0.5, 0.2), (2.2, 3.05, 2.6, -2.1, 0.5, 0.1)])
    body(p, 'armor', [(1.7, 2.9, 2.55, -2.1, 0.6), (2.8, 3.25, 2.7, -2.3, 0.6), (4.2, 3.45, 2.7, -2.3, 0.6), (5.0, 3.2, 2.3, -2.2, 0.5),
                      (5.35, 2.8, 1.9, -2.0, 0.4)], bevel=0.08)
    pockets = ram_tools('chest') + wells()
    carve(p, pockets, 4)

    p.lathe('frame', [(1.0, -0.4), (1.6, -0.4), (1.6, 0.2), (1.45, 0.36), (1.12, 0.36), (1.0, 0.22)], CORE, Z)
    p.cyl('rubber', CORE + [0, 0, -0.02], Z, 1.02, 0.1, ch=0)
    p.lathe('glow_core', [(0, 0.0), (0.6, 0.0), (0.52, 0.12), (0.3, 0.2), (0, 0.23)], CORE, Z)
    p.tube('glow_core', CORE + [0, 0, 0.05], Z, 0.96, 0.88, 0.06)
    p.bolts(CORE + [0, 0, 0.36], Z, 1.28, 18, 0.045)
    for s in (1, -1):
        p.box('frame', (0, cy + s * 1.36, cz + 0.45), (5.6, 0.22, 0.7), bevel=0.04)

    def side():
        # pectoral prow that hides the open shutter
        with p.at((2.4, cy + 0.05, cz + 0.8), face=(0.1, 0.0, 1)):
            o = [(-1.1, -1.2), (-0.8, -1.55), (0.7, -1.25), (1.25, -0.2), (1.3, 1.0), (0.8, 1.6), (-0.8, 1.6), (-1.1, 1.25)]
            crown(p, 'armor', chamfer2(o, 0.1), 0.3, 0.28, 0.22, (0.1, 0.1))
            crown(p, 'bone', chamfer2([(-0.55, 0.15), (0.85, 0.35), (0.9, 0.95), (0.55, 1.25), (-0.55, 1.25)], 0.08), 0.62, 0.08, 0.15)
            crown(p, 'accent', [(-0.55, -0.25), (0.8, -0.05), (0.82, 0.22), (-0.55, 0.02)], 0.6, 0.05, 0.1)
            p.grille((0.05, -0.8, 0.57), Z, 1.0, 0.55, 5, glow='glow_core')
            for x, y in ((-0.9, 1.2), (1.08, 0.9), (-0.9, -1.15), (0.62, -1.12)):
                p.bolt((x, y, 0.38), Z, 0.05)
        p.box('frame', (3.05, cy, cz + 0.3), (0.5, 2.2, 1.2), bevel=0.08)
        with p.at((2.75, 4.8, 2.6), face=(0.25, 0.25, 1)):
            crown(p, 'dark', chamfer2(rect(1.1, 0.5), 0.1), 0.4, 0.05)
            for x in (-0.3, 0, 0.3):
                p.slab('glow_lamps', rect(0.2, 0.16, 0.03, x, 0), 0.43, 0.48, 0)
        p.cyl('frame', (sx - 1.3, sy, sz), X, 1.05, 0.8, ch=0.08)
        p.cyl('dark', (sx - 1.65, sy, sz), X, 1.35, 0.6, ch=0.12)
        p.tube('steel', (sx - 1.12, sy, sz), X, 1.12, 0.86, 0.1)
        body(p, 'dark', [(4.9, 0.85, 1.6, -2.5, 0.25, 0, 3.05), (5.5, 0.8, 1.3, -2.45, 0.25, 0, 3.05)])
        p.top('glow_vents', rect(1.1, 2.0, 0.05, 3.05, -1.2), 5.49, 5.53, bevel=0)
        for x in (2.35, 3.75):
            p.side('armor', chamfer2([(1.7, 5.0), (1.4, 5.75), (-2.4, 5.8), (-2.6, 5.0)], 0.08), x - 0.1, x + 0.1, bevel=0.04)
        p.side('armor', chamfer2([(2.9, 4.4), (2.5, 5.6), (1.2, 6.3), (-0.8, 6.4), (-1.6, 5.8), (-1.6, 5.0)], 0.12), 1.6, 2.2, bevel=0.12)
        p.side('bone', chamfer2([(2.3, 5.2), (2.1, 5.6), (1.2, 6.05), (-0.6, 6.12), (-0.9, 5.8), (0.8, 5.6)], 0.05), 2.18, 2.28, bevel=0.03)
        p.strip('shoulders', (1.9, 4.9, 2.76), (1.9, 5.5, 2.56), (0, 0.33, 1), 0.1)
        p.box('dark', (3.05, 2.35, 0.6), (0.5, 1.5, 2.0), bevel=0.08)
        p.grille((3.3, 2.35, 0.6), X, 1.6, 1.15, 7, glow='glow_vents')
        greeble(p, (3.22, 2.4, -1.2), X, 1.0, 1.2, 4)
        for n, off in (('back', (0, 0.45, 0.5)), ('gut', (0, 0.45, -0.5))):
            r = RAMS[n + 'L']
            q = np.array(r['pb'])
            p.clevis('frame', q, q + off, r['radius'])
        panel(p, 'armor', [(-0.7, 0.4), (0.8, 0.5), (0.6, -0.4), (-0.5, -0.5)], (2.4, 1.4, 2.0), (0.6, -0.5, 0.6), 0.15, 0.1)
        f = at('fanL')
        p.lathe('dark', [(1.05, -0.6), (1.4, -0.6), (1.45, 0.2), (1.32, 0.45), (1.08, 0.45), (1.05, 0.3)], f, (0, 0, -1))
        with p.tagged('mount'):
            p.cyl('rubber', f + [0, 0, 0.5], Z, 1.06, 0.1, ch=0)
            p.tube('glow_vents', f + [0, 0, 0.42], Z, 1.0, 0.5, 0.06)
        with p.tagged('detail'):
            for a in range(4):
                t = a * math.pi / 4
                d = np.array([math.cos(t), math.sin(t), 0]) * 1.1
                p.rod('steel', f + d - [0, 0, 0.38], f - d - [0, 0, 0.38], 0.035)
        st = at('stackL')
        ax = np.array(L['stackL']['axis'])
        p.tube('frame', st + ax * 1.4, ax, 0.66, 0.53, 1.6, ch=0.05)
        p.tube('armor', st + ax * 1.2, ax, 0.82, 0.64, 1.0, ch=0.1)
        p.pipe('rubber', [(0.5, 1.9, -3.3), (0.6, 1.1, -2.8), (0.5, 0.8, -1.6)], 0.13)
        p.pipe('rubber', [(3.2, 2.8, -2.8), (3.75, 2.5, -1.8), (3.6, 2.9, -1.0)], 0.11)
    p.both(side)
    body(p, 'armor', [(4.38, 1.7, 3.6, 2.2, 0.3, 0.25), (4.9, 1.6, 3.2, 2.0, 0.3, 0.2), (5.2, 1.4, 2.6, 2.0, 0.2, 0.1)])
    mark = len(p.items)
    body(p, 'dark', [(0.9, 0.9, 2.6, 1.8, 0.2, 0.2), (1.45, 1.6, 3.45, 2.2, 0.3, 0.25)])
    body(p, 'dark', [(1.8, 2.3, -2.0, -3.2, 0.3), (2.4, 3.2, -2.0, -3.5, 0.4), (4.6, 3.2, -2.0, -3.5, 0.4), (5.4, 2.2, -2.0, -3.1, 0.3)], bevel=0.1)
    carve(p, pockets, mark)
    body(p, 'armor', [(1.9, 0.45, -3.3, -3.95, 0.15), (5.2, 0.5, -3.1, -3.95, 0.15)])
    for i in range(7):
        y = 2.2 + i * 0.44
        p.strip('spine', (-0.22, y, -3.96), (0.22, y, -3.96), (0, 0, -1), 0.1)
    p.tube('frame', at('neck') + [0, 0.15, 0], Y, 1.35, 1.1, 0.5, ch=0.05)
    return p


def wells():
    """Bores in the back pack for the fans and the exhaust stacks."""
    def build(q):
        for s in 'LR':
            f = at('fan' + s)
            q.cyl('x', f + [0, 0, -0.3], Z, 1.04, 1.6, ch=0)
            st, ax = at('stack' + s), np.array(L['stack' + s]['axis'])
            q.rod('x', st + ax * 0.6, st + ax * 4.5, 0.52)
    return fixed(build)


def iris():
    p = Part('iris')
    p.tube('steel', (0, 0, 0.2), Z, 0.84, 0.72, 0.1, ch=0.02)
    for i in range(9):
        with p.at((0, 0, 0.24), axis=Z, angle=i * 2 * math.pi / 9):
            p.slab('brass', [(0.8, -0.06), (0.8, 0.08), (0.42, 0.3), (0.4, 0.22)], 0, 0.05, bevel=0)
    return p


def door():
    p = Part('doorL')
    p.slab('dark', [(0.02, -1.22), (1.5, -1.22), (1.5, 1.22), (0.02, 1.22)], -0.08, 0.06, bevel=0.02)
    with p.at((0, 0, 0.06)):
        crown(p, 'armor', chamfer2([(0.08, -1.05), (1.2, -1.05), (1.2, 1.05), (0.08, 1.05)], 0.1), 0.03, 0.05)
        p.strip('core', (0.25, -0.8, 0.07), (0.25, 0.8, 0.07), Z, 0.06, 0.03)
        for y in (-0.5, 0, 0.5):
            p.slab('frame', [(0.45, y - 0.12), (1.0, y + 0.05), (1.0, y + 0.17), (0.45, y)], 0.06, 0.12, 0)
    return p


def fan():
    p = Part('fan')
    p.lathe('steel', [(0, -0.4), (0.32, -0.4), (0.32, 0.0), (0.18, 0.22), (0, 0.28)], (0, 0, 0), (0, 0, -1))
    for i in range(11):
        with p.at(axis=Z, angle=i * 2 * math.pi / 11):
            with p.at((0.65, 0, 0), axis=X, angle=0.6):
                p.slab('frame', [(0.36, -0.16), (0.36, 0.16), (-0.36, 0.1), (-0.36, -0.1)], -0.02, 0.02, bevel=0)
    return p


def louver():
    p = Part('louver')
    p.top('armor', rect(1.18, 0.56, 0.04, 0, -0.25), -0.03, 0.06, bevel=0.015)
    p.cyl('steel', (0, 0, 0), X, 0.05, 1.24, ch=0)
    return p


def stack():
    p = Part('stackL')
    with p.at(face=np.array(L['stackL']['axis'])):
        p.tube('steel', (0, 0, 1.65), Z, 0.48, 0.38, 1.7, ch=0.03)
        p.lathe('dark', [(0.38, 2.3), (0.52, 2.3), (0.6, 2.65), (0.42, 2.65)], (0, 0, 0), Z)
        p.cyl('glow_vents', (0, 0, 2.2), Z, 0.39, 0.05, ch=0)
        for z in (1.5, 1.8, 2.1):
            p.tube('brass', (0, 0, z), Z, 0.51, 0.47, 0.08)
    return p


def flank():
    p = Part('flankL')
    with p.at((0.14, 0, -0.9), face=X):
        crown(p, 'armor', chamfer2([(-1.0, -0.75), (1.0, -0.75), (1.05, 0.6), (0.8, 0.8), (-1.0, 0.8)], 0.08), 0.15, 0.1)
        p.slab('dark', rect(1.2, 0.9, 0.1, 0.1, 0), 0.2, 0.27, 0)
        p.slab('hazard', rect(0.9, 0.12, 0, 0.1, -0.25), 0.25, 0.29, 0)
    p.cyl('steel', (0.12, 0, 0), Y, 0.1, 1.4, ch=0.02)
    return p


def neck():
    p = Part('neck')
    h = B['head']
    p.cyl('frame', (0, 0.05, 0), Y, 1.02, 0.4, ch=0.04)
    for s in (1, -1):
        p.side('frame', [(-0.45, 0.2), (0.45, 0.2)] + arc(0.26, -0.3, math.pi + 0.3, 9, (0, h)), *sorted((s * 0.5, s * 0.68)), bevel=0.02)
    return p


def head():
    p = Part('head')
    p.cyl('steel', (0, 0, 0), X, 0.24, 0.96, ch=0.02)
    p.box('frame', (0, 0.3, 0.1), (0.8, 0.5, 0.8), bevel=0.05)
    armor(p, 'dark', [(-1.1, ring(0.55, 0.5, 1.3, 0.2)), (-0.4, ring(0.85, 0.35, 1.6, 0.25, 0.85)), (0.9, ring(0.8, 0.35, 1.55, 0.25, 0.85)),
                      (1.7, ring(0.6, 0.5, 1.3, 0.18, 0.85))], 'z', 0.06)
    p.hull('glass', [(1.2, ring(0.8, 0.68, 1.25, 0.1)), (1.78, ring(0.66, 0.7, 1.2, 0.1))], 'z')

    def side():
        with p.at((0.36, 0.98, 1.78), face=(0.2, 0, 1)):
            p.slab('frame', [(-0.32, -0.16), (0.36, 0.0), (0.38, 0.22), (-0.32, 0.06)], -0.08, 0.06, 0.01)
            p.slab('glow_eyes', [(-0.27, -0.11), (0.31, 0.04), (0.32, 0.16), (-0.27, 0.01)], 0.04, 0.1, 0.0)
        p.slab('glow_eyes', [(0.14, 0.75), (0.5, 0.8), (0.5, 0.83), (0.14, 0.78)], 1.76, 1.8, 0)
        p.side('armor', chamfer2([(-0.9, 0.55), (-0.7, 1.3), (0.4, 1.3), (1.75, 0.7), (1.65, 0.35), (0.3, 0.22)], 0.08), 0.8, 0.98, bevel=0.05)
        p.side('dark', chamfer2([(0.4, 0.42), (1.45, 0.48), (1.5, 0.66), (0.6, 1.05)], 0.04), 0.97, 1.03, bevel=0.02)
        p.side('dark', chamfer2([(-1.0, 1.15), (-0.3, 1.4), (-1.0, 1.85), (-1.9, 1.9)], 0.04), 0.6, 0.7, bevel=0.02)
        p.pipe('rubber', [(0.5, 0.4, -0.6), (0.6, 0.15, -0.9), (0.3, -0.1, -0.7)], 0.07)
    p.both(side)
    armor(p, 'armor', [(0.5, ring(0.62, 0.15, 0.68, 0.12)), (1.6, ring(0.52, 0.15, 0.62, 0.12)), (2.05, ring(0.3, 0.25, 0.55, 0.08))], 'z', 0.04)
    p.grille((0, 0.4, 2.06), Z, 0.34, 0.16, 3, glow='glow_vents')

    armor(p, 'armor', [(-1.2, ring(0.45, 1.15, 1.45, 0.12)), (-0.4, ring(0.68, 1.4, 1.8, 0.15)), (0.75, ring(0.95, 1.4, 2.3, 0.2))], 'z', 0.05)
    p.side('accent', chamfer2([(-1.3, 1.45), (-0.75, 1.62), (-1.0, 1.95), (-1.6, 1.98)], 0.04), -0.1, 0.1, bevel=0.03)
    p.rod('steel', (0.3, 1.5, -1.0), (0.35, 2.8, -1.8), 0.03)

    def path(q):
        q.side('x', shell_pts(SHUT - GAP, HOOD + 0.3, math.radians(-24), math.radians(70), 16, (at('visor')[2], at('visor')[1])), -0.88, 0.88, bevel=0)
    carve(p, fixed(path))
    # fixed brow, concentric with the shutter that swings up beneath it
    _, hy, hz = at('visor')
    c = (hz, hy)
    p.side('armor', shell_pts(HOOD, HOOD + 0.2, math.radians(28), math.radians(110), 10, c), -0.98, 0.98, bevel=0.04)
    p.side('dark', shell_pts(HOOD + 0.18, HOOD + 0.27, math.radians(40), math.radians(100), 8, c), -0.3, 0.3, bevel=0.02)
    p.side('accent', shell_pts(HOOD + 0.19, HOOD + 0.23, math.radians(30), math.radians(36), 3, c), -0.8, 0.8, bevel=0)
    for s in (1, -1):
        cheek = arc(HOOD + 0.2, math.radians(110), math.radians(-24), 14, c) + [(hz - 0.3, hy - 0.6), (hz - 0.9, hy - 0.1)]
        p.side('armor', cheek, *sorted((s * 0.9, s * 1.04)), bevel=0.03)
        p.cyl('steel', (s * 1.07, hy, hz), X, 0.2, 0.08, ch=0.02)
        p.bolts((s * 1.04, hy, hz), (s, 0, 0), 0.3, 6, 0.03)
    return p


def visor():
    """A curved shutter on a hinge through the head. It swings up under the fixed brow to bare the optics."""
    p = Part('visor')
    r = math.radians
    p.side('dark', shell_pts(SHUT, SHUT + 0.07, r(-20), r(24), 8), -0.82, 0.82, bevel=0.01)
    p.side('accent', shell_pts(SHUT + 0.06, SHUT + 0.09, r(-8), r(-3), 3), -0.6, 0.6, bevel=0)
    for s in (1, -1):
        p.side('frame', shell_pts(SHUT, SHUT + 0.09, r(-20), r(24), 8), *sorted((s * 0.78, s * 0.83)), bevel=0)
    return p
