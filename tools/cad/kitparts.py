"""Solids of the flight and weapon kit. Left-hand parts are modelled; right-hand ones are mirrored."""
import math
import numpy as np
from build123d import Plane
from kit import Part, chamfer2, armor, crown, fins, body, shell_pts, unit
from kitspec import K, links, FOES
import kitfoes

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
UP = (0, 0, -1)


def chine(w, top, bot, mid=0.0, deck=0.45, keel=0.5, cx=0.0):
    """Chined fuselage section (x, z) for lofts along y. `top` is the height toward -z, `bot` toward +z."""
    pts = [(-w * deck, mid - top), (w * deck, mid - top), (w * 0.78, mid - top * 0.5), (w, mid), (w * 0.8, mid + bot * 0.6),
           (w * keel, mid + bot), (-w * keel, mid + bot), (-w * 0.8, mid + bot * 0.6), (-w, mid), (-w * 0.78, mid - top * 0.5)]
    return np.array(pts) + [cx, 0]


def fuse(p, mat, rows, bevel=0.05):
    """rows: (y, half width, top, bot, mid, ...)"""
    return armor(p, mat, [(r[0], chine(*r[1:])) for r in rows], 'y', bevel)


def foil(lead, trail, t, z=0.0, camber=0.6):
    """Faceted wing section (z, y) for lofts along x. Thickness mostly toward -z."""
    c = lead - trail
    up, dn = t * camber, t * (1 - camber)
    return np.array([(z, lead), (z - up * 0.7, lead - c * 0.12), (z - up, lead - c * 0.3), (z - up * 0.8, lead - c * 0.65),
                     (z - up * 0.12, trail), (z + dn * 0.12, trail), (z + dn * 0.8, lead - c * 0.6), (z + dn, lead - c * 0.28), (z + dn * 0.6, lead - c * 0.1)])


def wingsec(p, mat, rows):
    """rows: (x, lead, trail, thickness, z)"""
    return p.hull(mat, [(r[0], foil(*r[1:])) for r in rows], 'x')


# ------------------------------------------------------------------ dorsal body
FRONT_Y = K['noseAt'][1] - K['noseSlide']


def pack():
    p = Part('pack')
    wr, fr = np.array(K['wingRoot']), np.array(K['finRoot'])
    F = FRONT_Y
    with p.tagged('mount'):
        p.box('frame', (0, 3.5, -4.3), (0.8, 3.2, 0.9))
        for s in (1, -1):
            p.beam('frame', (s * 0.3, 4.9, -3.6), (s * 0.8, 5.0, -4.6), 0.5, 0.5)
            p.beam('frame', (s * 0.3, 1.6, -3.2), (s * 0.8, 0.8, -4.6), 0.5, 0.5)
    # keel under the tunnel, dropping toward the legs at the tail
    fuse(p, 'dark', [(-7.6, 0.5, 0.3, 0.5, -4.5), (-5.5, 1.4, 0.3, 1.8, -4.6), (-2.0, 2.2, 0.25, 1.6, -4.65), (0.8, 2.4, 0.25, 0.35, -4.65), (F, 2.3, 0.25, 0.35, -4.65)])
    # tail cone behind the tunnel
    fuse(p, 'armor', [(-7.8, 0.5, 0.4, 0.4, -5.4), (-5.8, 1.6, 1.1, 0.8, -5.6), (-3.8, 2.45, 1.5, 0.9, -5.7, 0.5, 0.8)])
    p.lathe('frame', [(0.35, 0), (0.6, 0), (0.52, 0.9), (0.42, 0.9)], (0, -7.7, -5.4), (0, -1, 0))
    p.cyl('glow_thrust', (0, -8.1, -5.4), Y, 0.42, 0.05, ch=0)
    # roof of the tunnel and canopy
    fuse(p, 'armor', [(-3.9, 2.45, 0.6, 0.15, -6.77, 0.5, 0.9), (0.0, 2.5, 0.8, 0.15, -6.77, 0.45, 0.9), (3.5, 2.45, 0.75, 0.15, -6.77, 0.45, 0.9), (F, 2.3, 0.35, 0.15, -6.77, 0.5, 0.9)], 0.03)
    fuse(p, 'glass', [(0.6, 0.6, 0.1, 0.2, -7.5), (1.8, 1.0, 0.7, 0.2, -7.5), (3.6, 0.95, 0.65, 0.2, -7.45), (5.6, 0.45, 0.1, 0.2, -7.1)], 0.02)
    fuse(p, 'dark', [(2.6, 1.03, 0.73, 0.2, -7.48), (2.8, 1.02, 0.72, 0.2, -7.47)], 0.01)
    for i in range(5):
        p.strip('spine', (-0.6, -3.2 + i * 0.6, -7.42 - i * 0.03), (0.6, -3.2 + i * 0.6, -7.42 - i * 0.03), UP, 0.12)

    def side():
        p.box('armor', (2.25, (F - 3.8) / 2, -5.8), (0.3, F + 3.8, 1.9), bevel=0.03)
        p.side('dark', [(-6.3, -3.0), (-5.2, -3.4), (-5.2, 2.0), (-6.3, 2.6)], 2.39, 2.45, bevel=0.01)
        p.strip('spine', (2.46, -2.6, -5.75), (2.46, 1.6, -5.75), X, 0.12, 0.03)
        p.side('accent', [(-6.5, 3.0), (-5.0, 3.4), (-5.0, 3.9), (-6.5, 3.5)], 2.39, 2.44, bevel=0)
        # shoulder that carries the wing pivot
        with p.tagged('mount'):
            p.beam('frame', (2.2, wr[1], wr[2] + 0.55), (wr[0], wr[1], wr[2] + 0.55), 1.3, 0.3, up=Z)
            p.cyl('frame', (wr[0], wr[1], wr[2] + 0.55), Z, 0.85, 0.3, ch=0.04)
            p.cyl('steel', (wr[0], wr[1], wr[2] + 0.2), Z, 0.25, 1.0, ch=0.02)
            p.cyl('frame', fr, Y, 0.25, 2.6, ch=0.03)
            p.beam('frame', fr + [-0.3, 0, 0.8], fr, 1.8, 0.4, up=X)
    p.both(side)
    return p


# ------------------------------------------------------------------ nose
def boom():
    """First stage of the telescoping nose. Origin at its front end."""
    p = Part('boom')
    L = 9.2
    p.box('dark', (0, -L / 2, 0.68), (4.0, L, 0.12), bevel=0.02)
    p.box('frame', (0, -L + 0.12, 0), (4.0, 0.24, 1.4), bevel=0.02)

    def side():
        p.side('armor', [(-0.75, -L), (0.74, -L), (0.74, 0.0), (0.0, 0.0), (-0.75, -1.2)], 1.86, 2.02, bevel=0.02)
        p.side('accent', [(-0.6, -2.6), (0.6, -2.1), (0.6, -1.6), (-0.6, -2.1)], 2.01, 2.05, bevel=0)
        p.strip('nav', (2.02, -4.0, 0.1), (2.02, -2.9, 0.1), X, 0.14, 0.03)
    p.both(side)
    return p


def prow():
    p = Part('prow')
    L = K['prowLen']
    rows = [(-4.6, 1.75, 0.75, 0.52, 0.0, 0.6, 0.8), (0.0, 1.75, 0.75, 0.52, 0.0, 0.6, 0.8), (2.2, 1.4, 0.55, 0.44, 0.1, 0.55, 0.7),
            (3.9, 0.85, 0.35, 0.33, 0.2, 0.5, 0.6), (L, 0.18, 0.1, 0.12, 0.3)]
    fuse(p, 'armor', rows, 0.03)
    fuse(p, 'accent', [(2.8, 1.24, 0.52, 0.42, 0.135, 0.53, 0.66), (3.2, 1.11, 0.47, 0.39, 0.16, 0.52, 0.64)], 0.01)
    fuse(p, 'dark', [(-4.0, 0.5, 0.04, 0.05, -0.75, 0.8, 0.9), (0.0, 0.6, 0.05, 0.05, -0.75, 0.8, 0.9), (2.0, 0.35, 0.04, 0.05, -0.48, 0.8, 0.9)], 0.01)
    p.rod('steel', (0, L - 0.1, 0.3), (0, L + 0.9, 0.36), 0.06, r2=0.02)

    def side():
        p.strip('nav', (1.7, 0.3, 0.02), (1.45, 2.0, 0.09), (1, 0.16, 0), 0.14, 0.03)
    p.both(side)
    return p


# ------------------------------------------------------------------ wings
def wing():
    p = Part('wing')
    S, sw, g = K['wingSpan'], K['wingSweep'], K['tipGap']
    with p.tagged('mount'):
        p.tube('frame', (0, 0, 0), Z, 0.7, 0.27, 0.6, ch=0.04)
        p.gear('brass', (0, 0, -0.36), Z, 0.6, 20, 0.1, ri=0.3)

    def row(k, grow=0.0):
        return (1.3 + (S - 1.3) * k, 1.9 + (sw + 1.3 - 1.9) * k, -2.0 + (sw - 1.3 + 2.0) * k, 0.8 - 0.3 * k + grow, 0.05)
    wingsec(p, 'armor', [(0.5, 1.3, -1.6, 0.75, 0.05), row(0), row(1), (S + 0.5, sw + 0.7, sw - 0.8, 0.3, 0.05)])
    a, b = row(0.05), row(0.93)
    wingsec(p, 'dark', [(a[0], a[1] + 0.12, a[1] - 0.6, 0.45, 0.05), (b[0], b[1] + 0.1, b[1] - 0.45, 0.3, 0.05)])
    wingsec(p, 'dark', [(a[0], a[2] + 0.3, a[2] - 0.7, 0.3, 0.05), (b[0], b[2] + 0.3, b[2] - 0.4, 0.22, 0.05)])
    wingsec(p, 'accent', [row(0.6, 0.05), row(0.72, 0.05)])
    n = unit(np.array([-(b[1] - a[1]), b[0] - a[0], 0]))
    p.strip('nav', (a[0], a[1] + 0.12, 0.05), (b[0], b[1] + 0.1, 0.05), n, 0.1)
    with p.tagged('mount'):
        p.cyl('frame', (S, sw, -0.3), Z, 0.65, 0.2, ch=0.03)
        p.cyl('steel', (S, sw, -g / 2 - 0.1), Z, 0.22, g, ch=0.02)
    return p


def outer():
    p = Part('outer')
    S, lead = K['tipSpan'], K['tipLead']
    with p.tagged('mount'):
        p.tube('frame', (0, 0, 0), Z, 0.6, 0.24, 0.4, ch=0.04)
        p.cyl('dark', (0, 0, -0.26), Z, 0.45, 0.12, ch=0.03)

    def row(k, grow=0.0):
        c = lead * k
        return (0.3 + (S - 0.3) * k, c + 1.3 - 0.9 * k, c - 1.3 + 0.7 * k, 0.48 - 0.26 * k + grow, 0.0)
    wingsec(p, 'armor', [row(0), row(0.5), row(1)])
    wingsec(p, 'accent', [row(0.66, 0.05), row(0.76, 0.05)])
    wingsec(p, 'dark', [row(0.85, 0.04), row(1, 0.04)])
    a, b = row(0.08), row(0.8)
    wingsec(p, 'dark', [(a[0], a[2] + 0.3, a[2] - 0.4, 0.2, 0), (b[0], b[2] + 0.3, b[2] - 0.2, 0.14, 0)])
    p.strip('nav', (a[0], a[1] - 0.4, -0.27), (b[0], b[1] - 0.25, -0.15), UP, 0.09)
    e = row(1)
    tip = np.array([S, (e[1] + e[2]) / 2, 0])
    p.lathe('dark', [(0, -1.1), (0.2, -0.8), (0.28, -0.2), (0.26, 0.7), (0.12, 1.2), (0, 1.3)], tip, Y)
    p.cyl('glow_nav', tip + [0, 1.2, 0], Y, 0.14, 0.2, ch=0)
    return p


def fin():
    p = Part('fin')
    with p.tagged('mount'):
        p.tube('frame', (0, 0, 0), Y, 0.34, 0.27, 1.4, ch=0.02)
    with p.at(axis=Y, angle=-0.45):
        o = [(-0.2, 1.8), (-4.0, -1.6), (-4.0, -3.2), (-0.2, -1.9)]
        p.side('armor', chamfer2(o, 0.1), -0.13, 0.13, bevel=0.05)
        p.side('accent', [(-2.7, -0.5), (-3.3, -1.0), (-3.3, -2.95), (-2.7, -2.75)], -0.16, 0.16, bevel=0)
        p.cyl('glow_beacon', (0, -2.4, -4.05), Y, 0.12, 0.6, ch=0)
        p.strip('nav', (0.14, 1.1, -0.8), (0.14, -0.3, -2.4), X, 0.08)
    return p


# ------------------------------------------------------------------ engine pods
def arcsec(r, th, a0, a1, c=(0, 0), n=9):
    return np.array(shell_pts(r, r + th, a0, a1, n, c))


def pod():
    """Nacelle behind the calf. Intake toward +y (the knee), exhaust toward -y."""
    p = Part('pod')
    R, r = K['podR'], K['nozzleR']
    ri = r + 0.08
    c = np.array(K['cowlAt'])
    cc = (c[0], c[2])
    cr = K['cowlR']
    p.lathe('dark', [(ri, -1.7), (R * 0.93, -1.7), (R, -0.9), (R, 1.8), (R * 0.94, 2.6), (ri + 0.05, 2.8), (ri, 2.6)])
    p.lathe('armor', [(R * 0.98, -1.0), (R + 0.1, -0.7), (R + 0.12, 1.6), (R * 0.97, 2.4), (R * 0.92, 2.4)])
    p.lathe('accent', [(R + 0.1, 1.0), (R + 0.15, 1.03), (R + 0.15, 1.35), (R + 0.1, 1.38)])
    p.tube('frame', (0, -1.6, 0), Y, R * 0.99, ri, 0.3, ch=0.03)
    p.cyl('rubber', (0, 2.3, 0), Y, ri + 0.01, 0.06, ch=0)
    p.lathe('steel', [(0, 2.3), (0.36, 2.3), (0.24, 2.7), (0, 3.05)])
    p.tube('glow_thrust', (0, 2.35, 0), Y, ri - 0.04, ri - 0.2, 0.05)
    with p.tagged('detail'):
        for i in range(12):
            with p.at((0, 2.47, 0), axis=Y, angle=i * math.pi / 6):
                p.box('frame', (0.68, 0, 0), (0.66, 0.04, 0.2), bevel=0)
    mid = math.atan2(-cc[1], -cc[0])
    armor(p, 'dark', [(-1.5, arcsec(cr - 0.32, 0.22, mid - 0.75, mid + 0.75, cc)), (1.4, arcsec(cr - 0.32, 0.22, mid - 0.75, mid + 0.75, cc))], bevel=0.02)
    d = unit(np.array([-cc[0], 0, -cc[1]]))
    o = np.array([cc[0], 0, cc[1]])
    far = np.hypot(*cc)
    # bridges above and below the travel of the shroud
    for y in (-1.62, 1.95):
        p.beam('frame', o + d * (cr - 0.25) + [0, y, 0], o + d * (far - R + 0.25) + [0, y, 0], 1.0, 0.2, up=Y, bevel=0.03)
    with p.tagged('mount'):
        for y in (-0.8, 0.9):
            p.beam('frame', o + d * 1.2 + [0, y, 0], o + d * (cr - 0.25) + [0, y, 0], 0.5, 0.5)
        a0, a1 = mid - 0.4, mid + K['cowlTurn'] + K['cowlLead'] + 0.5
        p.hull('steel', [(1.78, arcsec(cr - 0.3, 0.5, a0, a1, cc, 15)), (1.9, arcsec(cr - 0.3, 0.5, a0, a1, cc, 15))])
    p.strip('nav', (0, -0.6, -R - 0.13), (0, 0.8, -R - 0.13), UP, 0.12)
    p.grille((R + 0.12, 0.1, 0), X, 0.8, 1.0, 5, glow='glow_thrust')
    return p


def nozzle():
    p = Part('nozzle')
    r, e = K['nozzleR'], K['exhaust']
    top = e + K['podSlide'] + 0.8
    p.tube('steel', (0, (top + e + 1.1) / 2, 0), Y, r, r - 0.1, top - e - 1.1)
    for y in (e + 1.7, e + 2.8):
        p.tube('frame', (0, y, 0), Y, r + 0.03, r - 0.02, 0.18)
    p.lathe('dark', [(r - 0.12, e + 1.2), (r, e + 1.2), (r + 0.02, e + 0.8), (r * 0.88, e), (r * 0.8, e), (r - 0.16, e + 0.8)])
    with p.tagged('detail'):
        for i in range(14):
            with p.at(axis=Y, angle=i * 2 * math.pi / 14):
                p.beam('frame', (r + 0.01, e + 0.9, 0), (r * 0.9, e + 0.02, 0), 0.2, 0.04, up=X, bevel=0.01)
    p.cyl('glow_thrust', (0, e + 0.75, 0), Y, r - 0.14, 0.06, ch=0)
    p.lathe('frame', [(0, e + 0.8), (0.36, e + 0.8), (0, e + 0.15)])
    return p


def shroud():
    """Curved shroud that turns about the axis of the shin to close over the side and front of the leg."""
    p = Part('shroud')
    c = np.array(K['cowlAt'])
    mid = math.atan2(-c[2], -c[0]) + K['cowlTurn'] + K['cowlLead']
    r = K['cowlR']
    h = 0.9
    armor(p, 'armor', [(-1.4, arcsec(r, 0.16, mid - h, mid + h)), (1.2, arcsec(r, 0.16, mid - h, mid + h)), (1.65, arcsec(r, 0.12, mid - h * 0.8, mid + h * 0.8))], bevel=0.02)
    p.hull('accent', [(0.4, arcsec(r + 0.15, 0.05, mid - h * 0.8, mid + h * 0.8)), (0.8, arcsec(r + 0.15, 0.05, mid - h * 0.8, mid + h * 0.8))])
    p.hull('dark', [(-1.1, arcsec(r + 0.15, 0.06, mid - 0.4, mid + 0.4, n=5)), (0.1, arcsec(r + 0.15, 0.06, mid - 0.4, mid + 0.4, n=5))])
    p.hull('glow_nav', [(-0.9, arcsec(r + 0.2, 0.04, mid - 0.03, mid + 0.03, n=3)), (-0.1, arcsec(r + 0.2, 0.04, mid - 0.03, mid + 0.03, n=3))])
    return p


# ------------------------------------------------------------------ arm cannon
def gun():
    """Cradle bolted to the outside of the forearm."""
    p = Part('gun')
    gx, gy, gz = K['gunAt']
    with p.tagged('mount'):
        p.box('frame', (1.3, 1.1, -gz), (0.5, 1.8, 1.3), bevel=0.05)
        for y in (0.5, 1.7):
            p.box('dark', (1.2, y, -gz * 0.5), (0.5, 0.45, 1.5), bevel=0.05)
    p.box('frame', (1.02, 0.2, 0), (0.14, 3.6, 1.5), bevel=0.03)
    for s in (1, -1):
        p.box('steel', (0.93, 0.2, s * 0.4), (0.08, 3.4, 0.14), bevel=0.01)
        p.side('armor', chamfer2([(s * 0.98, 2.0), (s * 1.2, 1.7), (s * 1.22, -0.8), (s * 1.06, -1.6), (s * 0.98, -1.5)], 0.05), -0.1, 1.08, bevel=0.04)
        p.box('frame', (1.02, 0.2, s * 0.9), (0.14, 3.0, 0.4), bevel=0.02)
    p.cyl('dark', (0.3, 0.4, -1.5), Y, 0.28, 2.0, ch=0.05)
    p.tube('glow_charge', (0.3, 0.4, -1.5), Y, 0.3, 0.26, 1.1)
    for y in (-0.3, 0.15, 0.65, 1.1):
        p.tube('frame', (0.3, y, -1.5), Y, 0.33, 0.26, 0.1)
    return p


def slide():
    p = Part('slide')
    M = K['muzzle']
    pr, py = K['petalAt']
    # breech
    body(p, 'armor', [(2.4, 0.55, 0.5, -0.5, 0.18), (1.9, 0.78, 0.72, -0.72, 0.25), (-0.6, 0.8, 0.75, -0.75, 0.25), (-1.4, 0.62, 0.6, -0.6, 0.2)])
    body(p, 'dark', [(2.7, 0.4, 0.35, -0.35, 0.1), (2.3, 0.5, 0.45, -0.45, 0.15)])
    with p.at((-0.79, 0.6, 0), face=(-1, 0, 0)):
        crown(p, 'dark', chamfer2([(-0.45, 1.2), (0.45, 1.2), (0.45, -1.0), (0, -1.5), (-0.45, -1.0)], 0.06), 0.04, 0.06)
        p.slab('accent', [(-0.4, -0.2), (0.4, 0.1), (0.4, 0.4), (-0.4, 0.1)], 0.08, 0.13, 0)
        p.strip('charge', (0, -0.4, 0.1), (0, -1.1, 0.1), Z, 0.1)
    p.strip('charge', (0.2, 1.7, 0.74), (0.2, -0.4, 0.76), Z, 0.1)
    p.strip('charge', (-0.2, 1.7, -0.74), (-0.2, -0.4, -0.76), (0, 0, -1), 0.1)
    fins(p, 'frame', (-0.9, 1.3, 0), (-1, 0, 0), 0.7, 0.6, 6, 0.1)
    p.box('dark', (-0.3, 1.0, 0.82), (0.3, 1.2, 0.16), bevel=0.03)
    p.box('glow_charge', (-0.3, 0.39, 0.83), (0.18, 0.04, 0.1), bevel=0)
    # barrel core
    p.lathe('frame', [(0, -1.3), (0.62, -1.3), (0.62, -1.6), (0.3, -1.8), (0, -1.8)])
    p.tube('steel', (0, -(M + 1.6) / 2, 0), Y, 0.26, 0.17, M - 1.6)
    p.cyl('glow_charge', (0, -M + 0.5, 0), Y, 0.18, 0.1, ch=0)
    # three accelerator rails outside the rotor
    for i in range(3):
        a = i * 2 * math.pi / 3 + math.pi / 2
        with p.at(axis=Y, angle=math.pi / 2 - a):
            p.side('dark', [(0.66, -1.0), (0.9, -1.2), (0.9, py + 0.2), (0.7, py + 0.1), (0.68, -1.5)], -0.13, 0.13, bevel=0.02)
            p.box('glow_charge', (0, (py - 1.4) / 2, 0.91), (0.08, abs(py) - 2.0, 0.04), bevel=0)
            with p.tagged('mount'):
                for s in (1, -1):
                    p.box('frame', (s * 0.2, py, pr), (0.08, 0.3, 0.3), bevel=0.01)
                p.cyl('steel', (0, py, pr), X, 0.06, 0.5, ch=0)
    p.tube('frame', (0, py + 0.35, 0), Y, 0.86, 0.68, 0.3, ch=0.03)
    p.tube('brass', (0, -1.75, 0), Y, 0.92, 0.6, 0.12)
    return p


def rotor():
    p = Part('rotor')
    M = K['muzzle']
    _, py = K['petalAt']
    p.tube('frame', (0, -2.1, 0), Y, 0.6, 0.3, 0.25, ch=0.03)
    p.tube('frame', (0, py - 0.6, 0), Y, 0.58, 0.3, 0.2, ch=0.03)
    p.tube('steel', (0, -M + 0.6, 0), Y, 0.56, 0.3, 0.2, ch=0.03)
    for i in range(4):
        with p.at(axis=Y, angle=i * math.pi / 2):
            p.rod('frame', (0.45, -2.0, 0), (0.45, -M + 0.3, 0), 0.12)
            p.cyl('dark', (0.45, -M + 0.25, 0), Y, 0.14, 0.3, ch=0.02)
            for k in range(4):
                p.cyl('glow_charge', (0.45, -2.6 - k * 0.45, 0), Y, 0.15, 0.14, ch=0)
    for k in range(3):
        p.tube('brass', (0, -2.82 - k * 0.9, 0), Y, 0.62, 0.55, 0.08)
    return p


def petal():
    p = Part('petal')
    L = K['muzzle'] + K['petalAt'][1] + 0.3
    with p.tagged('mount'):
        p.tube('frame', (0, 0, 0), X, 0.13, 0.08, 0.28)
    p.side('armor', chamfer2([(-0.08, -0.15), (0.16, -0.2), (0.2, -L * 0.6), (-0.05, -L), (-0.14, -L + 0.2), (-0.12, -0.5)], 0.03), -0.2, 0.2, bevel=0.03)
    p.box('glow_charge', (0, -L * 0.5, -0.14), (0.16, L * 0.6, 0.05), bevel=0)
    p.box('accent', (0, -0.7, 0.19), (0.42, 0.3, 0.06), bevel=0)
    return p


LEFT = dict(wing=wing, outer=outer, fin=fin, pod=pod, shroud=shroud)
ONE = dict(pack=pack, boom=boom, prow=prow, nozzle=nozzle, gun=gun, slide=slide, rotor=rotor, petal=petal, **kitfoes.ALL)


def names():
    n = list(ONE) + [k + s for k in LEFT for s in 'LR']
    missing = ({l['shape'] for l in links.values()} | set(FOES)) - set(n)
    assert not missing, missing
    return n


def make(name):
    if name in ONE:
        p = ONE[name]()
    elif name[:-1] in LEFT and name[-1] in 'LR':
        p = LEFT[name[:-1]]()
        if name[-1] == 'R':
            p.items = [('glow_navR' if m == 'glow_nav' and name.startswith('outer') else m, s.mirror(Plane.YZ), t) for m, s, t in p.items]
    p.name = name
    return p
