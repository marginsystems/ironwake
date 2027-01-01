"""Solids of the enemy drones and the shards they break into. +Z forward, Y up."""
import math
import numpy as np
from kit import Part, chamfer2, armor, crown, greeble
from kitspec import FOE_DIMS

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def hullsec(w, top, bot, cy=0.0, deck=0.5, cx=0.0):
    return np.array([(-w * deck, cy + top), (w * deck, cy + top), (w, cy + top * 0.15), (w * 0.85, cy - bot * 0.5), (w * 0.45, cy - bot),
                     (-w * 0.45, cy - bot), (-w * 0.85, cy - bot * 0.5), (-w, cy + top * 0.15)]) + [cx, 0]


def fuse(p, mat, rows, bevel=0.04):
    return armor(p, mat, [(r[0], hullsec(*r[1:])) for r in rows], 'z', bevel)


def duct(p, c, r, h):
    p.lathe('slate', [(r, -h / 2), (r + 0.22, -h / 2), (r + 0.3, 0), (r + 0.24, h / 2), (r + 0.04, h / 2), (r, h / 2 - 0.08)], c, Y)
    p.tube('crimson', np.array(c) + [0, h * 0.1, 0], Y, r + 0.33, r + 0.25, h * 0.3)
    p.tube('glow_foeJet', np.array(c) + [0, -h / 2 + 0.06, 0], Y, r + 0.02, r - 0.1, 0.08)
    for a in (0.5, 2.6, 4.7):
        d = np.array([math.cos(a), 0, math.sin(a)])
        p.beam('frame', np.array(c) + [0, -h * 0.3, 0], np.array(c) + d * (r + 0.05) + [0, -h * 0.3, 0], 0.1, 0.08, bevel=0.01)
    p.cyl('frame', np.array(c) + [0, -h * 0.25, 0], Y, r * 0.25, h * 0.4)


def rotor(name, r):
    p = Part(name)
    p.lathe('steel', [(0, -0.1), (r * 0.24, -0.1), (r * 0.2, 0.12), (0, 0.2)])
    for i in range(7):
        with p.at(axis=Y, angle=i * 2 * math.pi / 7):
            with p.at((r * 0.58, 0.02, 0), axis=X, angle=0.45):
                p.box('frame', (0, 0, 0), (r * 0.72, 0.04, r * 0.26), bevel=0)
    return p


def barrel(p, a, b, r):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    p.rod('frame', a, b, r)
    p.rod('dark', a, a + d * 0.45, r * 1.7, ch=r * 0.2)
    p.rod('steel', a + d * 0.85, b, r * 1.3)
    p.rod('glow_foe', b - d * 0.01, b + d * 0.01, r * 0.8)


def drone():
    p = Part('drone')
    f, g = np.array(FOE_DIMS['droneFan']), np.array(FOE_DIMS['droneGun'])
    fuse(p, 'slate', [(-1.9, 0.5, 0.3, 0.3), (-1.0, 1.05, 0.7, 0.6), (0.6, 1.15, 0.75, 0.65), (1.5, 0.8, 0.45, 0.5, -0.05), (2.0, 0.4, 0.2, 0.25, -0.1)])
    fuse(p, 'crimson', [(-1.2, 0.7, 0.3, 0.1, 0.55), (0.5, 0.85, 0.35, 0.1, 0.6), (1.4, 0.5, 0.15, 0.1, 0.4)])
    # eye
    p.lathe('frame', [(0.3, 0), (0.5, 0), (0.52, 0.25), (0.42, 0.35), (0.3, 0.3)], (0, 0.0, 1.75), Z)
    p.lathe('glow_foe', [(0, 0.1), (0.32, 0.1), (0.25, 0.3), (0, 0.36)], (0, 0.0, 1.75), Z)
    barrel(p, g - [0, 0, 1.8], g, 0.13)
    p.box('frame', g - [0, -0.2, 1.9], (0.6, 0.5, 0.9))
    p.cyl('glow_foeJet', (0, 0, -1.92), Z, 0.25, 0.08, ch=0)
    p.side('slate', chamfer2([(-0.6, 0.8), (-1.6, 1.6), (-2.1, 1.6), (-1.8, 0.3)], 0.05), -0.06, 0.06, bevel=0.02)

    def side():
        p.beam('frame', (0.8, 0.1, -0.2), f - [1.1, 0, 0], 0.6, 0.3, w2=0.4, h2=0.25)
        p.top('crimson', chamfer2([(0.9, 0.6), (1.5, 0.1), (1.5, -0.8), (0.9, -1.2)], 0.05), 0.25, 0.4)
        duct(p, f, 1.0, 0.6)
        p.strip('foe', (1.13, 0.05, 0.7), (0.82, 0.0, 1.5), (0.9, 0, 0.4), 0.1)
        p.side('slate', chamfer2([(0.8, -0.3), (1.9, -0.7), (1.6, -1.0), (0.2, -0.6)], 0.04), 0.55, 0.7, bevel=0.02)
        p.grille((1.08, 0.0, -0.6), X, 0.6, 0.4, 4)
    p.both(side)
    return p


def gunship():
    p = Part('gunship')
    f, g = np.array(FOE_DIMS['gunshipFan']), np.array(FOE_DIMS['gunshipGun'])
    fuse(p, 'slate', [(-4.2, 0.9, 0.5, 0.5, 0.2), (-2.4, 1.9, 1.2, 1.0), (1.0, 2.1, 1.3, 1.1), (3.0, 1.5, 0.8, 0.9, -0.2), (4.4, 0.7, 0.35, 0.45, -0.4)])
    fuse(p, 'crimson', [(-2.8, 1.1, 0.4, 0.2, 0.95), (0.8, 1.4, 0.55, 0.2, 1.05), (2.6, 0.9, 0.3, 0.2, 0.6)])
    fuse(p, 'glass', [(1.8, 0.9, 0.4, 0.2, 0.75), (3.0, 0.8, 0.35, 0.2, 0.45), (3.8, 0.4, 0.1, 0.1, 0.1)])
    fuse(p, 'bone', [(0.0, 2.14, 1.33, 1.13), (0.35, 2.14, 1.33, 1.13)], 0.01)
    # sensor bar
    p.box('frame', (0, -0.35, 4.3), (1.3, 0.5, 0.4))
    p.box('glow_foe', (0, -0.35, 4.52), (1.1, 0.18, 0.06), bevel=0)
    p.lathe('frame', [(0.4, 0), (0.75, 0), (0.7, 0.6), (0.55, 0.6)], (0, 0.2, -4.1), (0, 0, -1))
    p.cyl('glow_foeJet', (0, 0.2, -4.3), Z, 0.5, 0.1, ch=0)
    greeble(p, (0, 1.6, -1.2), Y, 1.0, 1.6, 7, 9, up=Z)

    def side():
        p.top('slate', chamfer2([(1.5, 1.2), (2.9, 0.3), (2.9, -1.6), (1.5, -2.6)], 0.1), 0.2, 0.65, bevel=0.06)
        p.beam('frame', (1.6, 0.3, -0.6), f - [1.6, 0, 0], 1.2, 0.5)
        duct(p, f, 1.6, 1.0)
        # missile pod under the wing
        p.box('dark', (2.5, -0.4, -0.4), (0.8, 0.7, 1.8), bevel=0.06)
        for i in range(2):
            for j in range(2):
                p.cyl('glow_foe', (2.33 + i * 0.34, -0.55 + j * 0.3, 0.51), Z, 0.09, 0.04, ch=0)
        barrel(p, g - [0, 0, 3.2], g, 0.2)
        p.box('frame', g - [0.1, -0.3, 3.0], (0.8, 0.9, 1.6), bevel=0.06)
        with p.at((1.7, 0.2, 1.8), face=(0.95, 0.2, 0.25)):
            crown(p, 'crimson', chamfer2([(-1.2, 0.5), (1.0, 0.4), (1.3, -0.3), (-1.0, -0.6)], 0.1), 0.15, 0.1)
        p.strip('foe', (2.05, 0.1, -1.8), (2.1, 0.1, -0.3), X, 0.12)
        with p.at((1.0, 0.8, -3.0), axis=Z, angle=-0.6):
            p.side('slate', chamfer2([(0.8, 0), (-0.8, 2.2), (-1.8, 2.2), (-1.2, 0)], 0.08), -0.1, 0.1)
            p.side('crimson', [(-0.4, 1.6), (-0.8, 2.1), (-1.7, 2.1), (-1.55, 1.6)], -0.12, 0.12, bevel=0)
    p.both(side)
    return p


def shard(i):
    rng = np.random.default_rng(70 + i)
    p = Part(f'shard{i}')
    n = 5 + i
    a = np.linspace(0, 2 * math.pi, n, endpoint=False) + rng.uniform(-0.35, 0.35, n)
    r = rng.uniform(0.45, 0.9, n)
    o = np.c_[np.cos(a) * r * (1.3 if i == 1 else 1), np.sin(a) * r * (0.6 if i == 1 else 1)]
    p.slab(['crimson', 'slate', 'slate'][i], o, -0.08, 0.08, bevel=0.02)
    p.slab('frame', o * 0.6, -0.3, -0.05, bevel=0.02)
    p.slab('glow_foeJet', [o[0] * 1.04, o[1] * 1.04, o[1] * 0.8, o[0] * 0.8], -0.1, 0.1, bevel=0)
    return p


ALL = dict(drone=drone, droneFan=lambda: rotor('droneFan', 1.0), gunship=gunship, gunshipFan=lambda: rotor('gunshipFan', 1.6),
           shard0=lambda: shard(0), shard1=lambda: shard(1), shard2=lambda: shard(2))
