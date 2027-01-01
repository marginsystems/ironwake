"""Parametric solids for the mech, built with build123d on OpenCASCADE.

Callers give coordinates in the machine frame (metres, Y up, +Z forward). Every solid is
created in the CAD frame (millimetres, Z up): (x, y, z) -> (1000x, -1000z, 1000y).
"""
import math
from contextlib import contextmanager
import numpy as np
from build123d import Axis, Edge, Face, Location, Plane, Solid, Vector, Wire
from OCP.gp import gp_Trsf

TO_CAD = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)


def cad(p):
    return Vector(1000 * p[0], -1000 * p[2], 1000 * p[1])


def cdir(p):
    return Vector(p[0], -p[2], p[1])


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def basis(n, hint=(0, 1, 0)):
    """Rotation whose columns are (u, v, n)."""
    n = unit(n)
    h = np.asarray(hint, float)
    if abs(h @ n) > 0.95:
        h = np.array([0, 0, 1.0]) if abs(n[2]) < 0.9 else np.array([1.0, 0, 0])
    u = unit(np.cross(h, n))
    return np.stack([u, np.cross(n, u), n], 1)


def rotm(axis, a):
    x, y, z = unit(axis)
    c, s = math.cos(a), math.sin(a)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * (k @ k)


def wire(pts):
    return Wire.make_polygon([cad(p) for p in pts], close=True)


def fix(s):
    if s.volume < 0:
        s = Solid(s.wrapped.Reversed())
    return s


def loft(rings):
    return fix(Solid.make_loft([wire(r) for r in rings], True))


def prism(pts, d):
    return fix(Solid.extrude(Face(wire(pts)), cad(d)))


def inset(poly, d):
    """Offset a convex-ish 2D polygon inward by d."""
    p = np.asarray(poly, float)
    n = len(p)
    area = sum(p[i, 0] * p[(i + 1) % n, 1] - p[(i + 1) % n, 0] * p[i, 1] for i in range(n))
    sg = 1 if area > 0 else -1
    out = []
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        e1, e2 = unit(b - a), unit(c - b)
        n1, n2 = sg * np.array([-e1[1], e1[0]]), sg * np.array([-e2[1], e2[0]])
        m = n1 + n2
        m = unit(m) if np.linalg.norm(m) > 1e-6 else n1
        out.append(b + m * d / max(0.4, m @ n1))
    return np.array(out)


def chamfer2(poly, c):
    p = np.asarray(poly, float)
    out = []
    for i in range(len(p)):
        a, b, d = p[i - 1], p[i], p[(i + 1) % len(p)]
        k = min(c, 0.4 * np.linalg.norm(a - b), 0.4 * np.linalg.norm(d - b))
        out += [b + unit(a - b) * k, b + unit(d - b) * k]
    return np.array(out)


def rect(w, h, c=0.0, cx=0.0, cy=0.0):
    x, y = w / 2, h / 2
    r = [(-x, -y), (x, -y), (x, y), (-x, y)]
    r = chamfer2(r, c) if c > 0 else np.array(r, float)
    return r + [cx, cy]


def ngon(r, n, phase=0.0):
    return np.array([(r * math.cos(phase + 2 * math.pi * i / n), r * math.sin(phase + 2 * math.pi * i / n)) for i in range(n)])


def moved(s, R, t):
    """Apply a machine-frame transform to a CAD solid."""
    Rc = TO_CAD @ R @ TO_CAD.T
    tc = TO_CAD @ np.asarray(t, float) * 1000
    tr = gp_Trsf()
    if np.linalg.det(Rc) < 0:
        # reflect through the CAD YZ plane first, then apply the proper remainder
        s = s.mirror(Plane.YZ)
        Rc = Rc @ np.diag([-1.0, 1, 1])
    tr.SetValues(*Rc[0], tc[0], *Rc[1], tc[1], *Rc[2], tc[2])
    return s.moved(Location(tr))


class Part:
    """Collects the solids of one rigid link, grouped by material."""

    def __init__(self, name):
        self.name = name
        self.items = []  # (material, solid, tag)
        self.R, self.t = np.eye(3), np.zeros(3)
        self.tag = 'shell'

    @contextmanager
    def at(self, t=(0, 0, 0), R=None, axis=None, angle=0.0, face=None, up=(0, 1, 0), mirror=False):
        R0, t0 = self.R, self.t
        M = np.eye(3) if R is None else np.asarray(R, float)
        if axis is not None:
            M = M @ rotm(axis, angle)
        if face is not None:
            M = M @ basis(face, up)
        if mirror:
            M = M @ np.diag([-1.0, 1, 1])
        self.R, self.t = R0 @ M, t0 + R0 @ np.asarray(t, float)
        try:
            yield self
        finally:
            self.R, self.t = R0, t0

    @contextmanager
    def tagged(self, tag):
        old, self.tag = self.tag, tag
        try:
            yield self
        finally:
            self.tag = old

    def both(self, fn):
        fn()
        with self.at(mirror=True):
            fn()

    def add(self, mat, s):
        if not (np.allclose(self.R, np.eye(3)) and np.allclose(self.t, 0)):
            s = moved(s, self.R, self.t)
        self.items.append((mat, s, self.tag))
        return s

    # ---- primitives in the current frame
    def slab(self, mat, poly, z0, z1, bevel=0.04, back=None):
        """Extrude a 2D outline in local XY from z0 to z1 with bevelled rims."""
        poly = np.asarray(poly, float)
        back = bevel if back is None else back
        h = z1 - z0
        thin = 0.22 * min(np.ptp(poly, 0))
        bevel, back = min(bevel, 0.06), min(back, 0.06)
        bevel, back = min(bevel, h * 0.45, thin), min(back, h * 0.45, thin)
        ring = lambda q, z: [(a, b, z) for a, b in q]
        rings = []
        if back > 1e-4:
            rings.append(ring(inset(poly, back), z0))
        rings.append(ring(poly, z0 + back))
        rings.append(ring(poly, z1 - bevel))
        if bevel > 1e-4:
            rings.append(ring(inset(poly, bevel), z1))
        if len(rings) > 2:
            s = loft(rings)
            if s.is_valid:
                return self.add(mat, s)
        return self.add(mat, prism(ring(poly, z0), (0, 0, h)))

    def plate(self, mat, poly, origin, normal, thick, bevel=0.04, up=(0, 1, 0), back=0.0):
        with self.at(origin, face=normal, up=up):
            return self.slab(mat, poly, 0, thick, bevel, back)

    def box(self, mat, c, size, bevel=0.04, cut=None):
        sx, sy, sz = size
        bevel = min(bevel, 0.2 * min(size))
        cut = bevel * 1.5 if cut is None else cut
        with self.at(c):
            return self.slab(mat, rect(sx, sy, cut), -sz / 2, sz / 2, bevel)

    def hull(self, mat, sections, axis='y'):
        """Loft through sections [(level, poly2d)]. For axis y the outline is (x, z); x: (z, y); z: (x, y)."""
        f = {'y': lambda a, b, l: (a, l, b), 'x': lambda a, b, l: (l, b, a), 'z': lambda a, b, l: (a, b, l)}[axis]
        return self.add(mat, loft([[f(a, b, l) for a, b in poly] for l, poly in sections]))

    def side(self, mat, poly, x0, x1, bevel=0.04, back=None):
        """Outline in (z, y), extruded along x."""
        R = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], float)  # local x -> -z, local z -> +x
        with self.at(R=R):
            return self.slab(mat, [(-z, y) for z, y in poly], x0, x1, bevel, back)

    def top(self, mat, poly, y0, y1, bevel=0.04, back=None):
        """Outline in (x, z), extruded along y."""
        R = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
        with self.at(R=R):
            return self.slab(mat, [(x, -z) for x, z in poly], y0, y1, bevel, back)

    def lathe(self, mat, prof, c=(0, 0, 0), axis=(0, 1, 0), angle=360):
        """Revolve a profile of (radius, height) about an axis through c."""
        a = unit(axis)
        u = basis(a)[:, 0]
        c = np.asarray(c, float)
        pts = [c + u * r + a * h for r, h in prof]
        return self.add(mat, fix(Solid.revolve(Face(wire(pts)), angle, Axis(cad(c), cdir(a)))))

    def cyl(self, mat, c, axis, r, h, ch=None, r2=None):
        """Cylinder centred at c."""
        ch = min(r, h) * 0.12 if ch is None else ch
        r2 = r if r2 is None else r2
        e = h / 2
        if ch <= 0:
            return self.lathe(mat, [(0, -e), (r, -e), (r2, e), (0, e)], c, axis)
        return self.lathe(mat, [(0, -e), (r - ch, -e), (r, -e + ch), (r2, e - ch), (r2 - ch, e), (0, e)], c, axis)

    def tube(self, mat, c, axis, r, ri, h, ch=0.0):
        e = h / 2
        if ch <= 0:
            return self.lathe(mat, [(ri, -e), (r, -e), (r, e), (ri, e)], c, axis)
        return self.lathe(mat, [(ri, -e), (r - ch, -e), (r, -e + ch), (r, e - ch), (r - ch, e), (ri, e)], c, axis)

    def rod(self, mat, a, b, r, ch=0.0, r2=None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        return self.cyl(mat, (a + b) / 2, b - a, r, np.linalg.norm(b - a), ch, r2)

    def beam(self, mat, a, b, w, h, up=(0, 1, 0), bevel=0.03, w2=None, h2=None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        L = np.linalg.norm(b - a)
        with self.at(a, face=b - a, up=up):
            p, q = rect(w, h, bevel), rect(w2 or w, h2 or h, bevel)
            return self.hull(mat, [(0, p), (L, q)], 'z')

    def ball(self, mat, c, r):
        return self.add(mat, Solid.make_sphere(r * 1000, Plane(origin=cad(c))))

    def pipe(self, mat, pts, r):
        """A hose swept through points."""
        path = Edge.make_spline([cad(p) for p in pts])
        start = path.position_at(0)
        prof = Wire.make_circle(r * 1000, Plane(origin=start, z_dir=path.tangent_at(0)))
        with self.tagged('hose'):
            return self.add(mat, Solid.sweep(prof, Wire([path])))

    def bolt(self, c, n, r=0.05, mat='steel'):
        with self.tagged('detail'), self.at(c, face=n):
            self.add(mat, prism([(a, b, 0) for a, b in ngon(r, 6)], (0, 0, r * 0.7)))

    def bolts(self, c, n, radius, count, r=0.05, mat='steel', phase=0.0):
        B = basis(n)
        for i in range(count):
            a = phase + 2 * math.pi * i / count
            self.bolt(np.asarray(c, float) + B @ [radius * math.cos(a), radius * math.sin(a), 0], n, r, mat)

    def row(self, a, b, n, count, r=0.045, mat='steel'):
        for i in range(count):
            k = i / max(1, count - 1)
            self.bolt(np.asarray(a, float) * (1 - k) + np.asarray(b, float) * k, n, r, mat)

    def hub(self, c, axis, r, h, mat='frame', cap='steel', n=10, both=True):
        """A rotary joint housing with end caps and a bolt circle."""
        c, a = np.asarray(c, float), unit(axis)
        self.cyl(mat, c, a, r, h, ch=r * 0.08)
        for s in ((1, -1) if both else (1,)):
            e = c + a * s * h / 2
            self.cyl(cap, e + a * s * r * 0.04, a, r * 0.78, r * 0.1, ch=r * 0.03)
            self.cyl('dark', e + a * s * r * 0.11, a, r * 0.36, r * 0.08, ch=r * 0.03)
            with self.tagged('detail'):
                self.tube('brass', e + a * s * r * 0.095, a, r * 0.5, r * 0.42, r * 0.02)
            self.bolts(e + a * s * r * 0.09, a * s, r * 0.64, n, r * 0.055)

    def gear(self, mat, c, axis, r, teeth, h, depth=None, ri=0.0):
        depth = depth or r * 2.2 / teeth * 1.6
        pts = []
        for i in range(teeth):
            a = 2 * math.pi * i / teeth
            w = 2 * math.pi / teeth
            for f, k in ((0.0, 0), (0.18, 1), (0.45, 1), (0.63, 0)):
                rr = r - depth / 2 + depth * k
                pts.append((rr * math.cos(a + f * w), rr * math.sin(a + f * w)))
        with self.at(c, face=axis):
            outer = wire([(x, y, -h / 2) for x, y in pts])
            inner = [Wire.make_circle(ri * 1000, Plane(origin=cad((0, 0, -h / 2)), z_dir=cdir((0, 0, 1))))] if ri else []
            return self.add(mat, fix(Solid.extrude(Face(outer, inner), cad((0, 0, h)))))

    def grille(self, c, n, w, h, count, up=(0, 1, 0), mat='frame', back='rubber', glow=None):
        with self.at(c, face=n, up=up):
            self.slab(back, rect(w, h, 0.04), -0.02, 0.03, 0.0)
            if glow:
                self.slab(glow, rect(w * 0.86, h * 0.84), 0.03, 0.045, 0.0)
            with self.tagged('detail'):
                for i in range(count):
                    y = -h / 2 + h * (i + 0.5) / count
                    self.slab(mat, rect(w * 0.94, h / count * 0.45, 0, 0, y), 0.03, 0.1, 0.0)

    def strip(self, glow, a, b, n, w=0.08, d=0.05):
        """A light strip from a to b lying on a surface with normal n."""
        a, b, n = np.asarray(a, float), np.asarray(b, float), unit(n)
        L = np.linalg.norm(b - a)
        u = unit(b - a)
        v = unit(np.cross(n, u))
        nn = np.cross(u, v)
        with self.at((a + b) / 2, R=np.stack([u, v, nn], 1)):
            self.slab('dark', rect(L + w, w * 2.0, w * 0.4), -d, d * 0.6, 0.01, 0)
            self.slab('glow_' + glow, rect(L, w), 0, d * 1.2, 0.0)

    def lug(self, mat, pin, root, w, r, axis=(1, 0, 0)):
        """A mounting ear from a root point to a pin."""
        pin, root, ax = np.asarray(pin, float), np.asarray(root, float), unit(axis)
        d = pin - root
        L = np.linalg.norm(d)
        u = unit(d)
        v = np.cross(ax, u)
        pts = [(0, -r * 1.3)] + [(L + r * math.cos(t), r * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 7)] + [(0, r * 1.3)]
        with self.at(root, R=np.stack([u, v, ax], 1)):
            self.slab(mat, pts, -w / 2, w / 2, min(0.02, w * 0.2))

    def clevis(self, mat, pin, root, r, axis=(1, 0, 0)):
        """Two ears and a pin that hold a cylinder eye of barrel radius r."""
        pin, root, ax = np.asarray(pin, float), np.asarray(root, float), unit(axis)
        gap = r * 0.62 + 0.02
        w = r * 0.4
        with self.tagged('mount'):
            for s in (1, -1):
                o = ax * s * (gap + w / 2)
                self.lug(mat, pin + o, root + o, w, r * 0.8, ax)
            self.cyl('steel', pin, ax, r * 0.36, 2 * (gap + w) + r * 0.3, ch=r * 0.06)


def sec(w, f, b, c=0.2, cx=0.0, keel=0.0, taper=1.0):
    """Cross-section (x, z): half width w, front f, back b (both positive distances), corner cut c, front keel."""
    wf = w * taper
    pts = [(-w + c, -b), (w - c, -b), (w, -b + c), (w, f - c - (w - wf)), (wf - c, f)]
    pts += [(0, f + keel)] if keel else [(0, f)]
    pts += [(-wf + c, f), (-w, f - c - (w - wf)), (-w, -b + c)]
    return np.array(pts) + [cx, 0]


def shrink(poly, d):
    return inset(poly, d)


def arc(r, a0, a1, n=8, c=(0, 0)):
    return [(c[0] + r * math.cos(a), c[1] + r * math.sin(a)) for a in np.linspace(a0, a1, n)]


def shell_pts(r0, r1, a0, a1, n=10, c=(0, 0)):
    return arc(r1, a0, a1, n, c) + arc(r0, a1, a0, n, c)


def link_pts(a, b, ra, rb, n=7):
    """Outline of a flat link between two pins."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = math.atan2(b[1] - a[1], b[0] - a[0])
    return arc(rb, t - math.pi / 2, t + math.pi / 2, n, b) + arc(ra, t + math.pi / 2, t + 3 * math.pi / 2, n, a)


def armor(p, mat, sections, axis='y', bevel=0.06):
    """A lofted armor body with bevelled ends."""
    (l0, s0), (l1, s1) = sections[0], sections[-1]
    k = 1 if l1 > l0 else -1
    bevel = min(bevel, 0.06, 0.2 * min(np.ptp(s0, 0)), 0.2 * min(np.ptp(s1, 0)), 0.3 * abs(sections[1][0] - l0), 0.3 * abs(l1 - sections[-2][0]))
    body = [(l0, inset(s0, bevel)), (l0 + k * bevel, s0)] + list(sections[1:-1]) + [(l1 - k * bevel, s1), (l1, inset(s1, bevel))]
    f = {'y': lambda a, b, l: (a, l, b), 'x': lambda a, b, l: (l, b, a), 'z': lambda a, b, l: (a, b, l)}[axis]
    s = loft([[f(a, b, l) for a, b in poly] for l, poly in body])
    return p.add(mat, s) if s.is_valid else p.hull(mat, sections, axis)


def crown(p, mat, poly, thick, rise=0.12, shrink_=0.18, shift=(0, 0), bevel=0.03):
    """Armor plate in local XY with a raised, faceted crown on its +Z face."""
    poly = np.asarray(poly, float)
    c = poly.mean(0)
    # a crisp chamfered rim around a broad flat face
    d = min(0.2 * min(np.ptp(poly, 0)), max(0.02, min(rise * 1.1, shrink_ * min(np.ptp(poly, 0)) * 0.5)))
    top = inset(poly, d) + np.asarray(shift) * 0.4
    ring = lambda q, z: [(a, b, z) for a, b in q]
    s = loft([ring(poly, 0), ring(poly, thick), ring(top, thick + rise)])
    return p.add(mat, s) if s.is_valid else p.slab(mat, poly, 0, thick + rise, bevel)


def panel(p, mat, poly, origin, normal, thick, rise=0.1, shrink_=0.2, up=(0, 1, 0), shift=(0, 0)):
    with p.at(origin, face=normal, up=up):
        return crown(p, mat, chamfer2(poly, 0.06), thick, rise, shrink_, shift)


def greeble(p, origin, normal, w, h, seed, n=8, up=(0, 1, 0), depth=0.12):
    """A cluster of small mechanical blocks on a recessed bed."""
    rng = np.random.default_rng(seed)
    with p.at(origin, face=normal, up=up), p.tagged('detail'):
        p.slab('rubber', rect(w, h, 0.05), -0.05, 0.02, 0)
        for _ in range(n):
            bw, bh = rng.uniform(0.12, 0.4) * w, rng.uniform(0.1, 0.35) * h
            x, y = rng.uniform(-0.5, 0.5) * (w - bw), rng.uniform(-0.5, 0.5) * (h - bh)
            d = depth * rng.uniform(0.4, 1.2)
            m = ['frame', 'steel', 'dark', 'frame', 'brass'][rng.integers(0, 5)] if rng.random() < 0.9 else 'brass'
            if rng.random() < 0.3:
                p.cyl(m, (x, y, d), (1, 0, 0) if bw > bh else (0, 1, 0), min(bw, bh) * 0.4, max(bw, bh), ch=0)
            else:
                p.slab(m, rect(bw, bh, 0, x, y), 0, d, 0)


def fins(p, mat, origin, normal, w, h, n, depth=0.15, up=(0, 1, 0)):
    with p.at(origin, face=normal, up=up), p.tagged('detail'):
        for i in range(n):
            x = -w / 2 + w * (i + 0.5) / n
            p.slab(mat, rect(w / n * 0.4, h, 0, x, 0), 0, depth, 0)


def body(p, mat, rows, axis='y', bevel=0.05):
    """Lofted faceted body from rows (level, half width, front, back, cut, keel)."""
    secs = []
    for r in rows:
        l, w, f, b, c = r[:5]
        k = r[5] if len(r) > 5 else 0.0
        cx = r[6] if len(r) > 6 else 0.0
        secs.append((l, facet(w, f, b, c, k, cx)))
    return armor(p, mat, secs, axis, bevel)


def facet(w, f, b, c, k=0.0, cx=0.0):
    """Ten-sided section. f and b are signed z of the front and back faces."""
    d = f - b
    c = min(c, w * 0.7, d * 0.4)
    fw = w - c
    kw = fw * (0.3 if k else 0.5)
    pts = [(-fw, b), (fw, b), (w, b + c), (w, f - c), (fw, f), (kw, f + k), (-kw, f + k), (-fw, f), (-w, f - c), (-w, b + c)]
    return np.array(pts) + [cx, 0]
