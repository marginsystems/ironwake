"""Carves pockets into housings wherever a cylinder, a shaft or a neighbouring link sweeps through them.

Each tool is the envelope of a moving body, grown by the clearance of the manifest and placed in
the frame of the host over the travel of the joints between them.
"""
import itertools
import numpy as np
from kit import Part, moved
from common import M, L
from kin import assembly, chain, source

GAP = M['clearance'] + 0.02


def bounds(s):
    b = s.bounding_box()
    return np.array([b.min.X, b.min.Y, b.min.Z]), np.array([b.max.X, b.max.Y, b.max.Z])


def carve(p, tools, since=0):
    """Subtract tool solids (in the frame of p) from every shell solid of p."""
    if not tools:
        return p
    tb = [bounds(t) for t in tools]
    out = list(p.items[:since])
    for mat, s, tag in p.items[since:]:
        if tag != 'shell':
            out.append((mat, s, tag))
            continue
        lo, hi = bounds(s)
        hit = [t for t, (a, b) in zip(tools, tb) if (a < hi).all() and (b > lo).all()]
        if not hit:
            out.append((mat, s, tag))
            continue
        try:
            r = s.cut(*hit)
            pieces = [q for q in r.solids() if q.volume > 2e5]
            if not all(q.is_valid for q in pieces):
                raise ValueError
        except Exception:
            pieces = [s]
            for t in hit:
                nxt = []
                for q in pieces:
                    try:
                        c = q.cut(t)
                        nxt += [w for w in c.solids() if w.volume > 2e5] if c.is_valid else [q]
                    except Exception:
                        nxt.append(q)
                pieces = nxt
        out += [(mat, q, tag) for q in pieces]
    p.items = out
    return p


def poses(a, b, n=7):
    ca, cb = chain(L, a), chain(L, b)
    srcs = sorted({source(L, k) for k in ca + cb if (k in ca) != (k in cb)})
    grids = []
    for kind, k in srcs:
        lo, hi = (0, 1) if kind == 'channel' else (L[k]['lo'], L[k]['hi'])
        grids.append(np.linspace(lo, hi, n if len(srcs) == 1 else 3))
    return [{k: float(v) for (_, k), v in zip(srcs, c)} for c in itertools.product(*grids)]


def frames(pose):
    return {o: (R, t) for _, o, R, t in assembly(M, pose) if o in L}


def ram_tools(host, n=9, reach=3.0):
    """One wedge per cylinder pinned to host: the space the cylinder sweeps, seen from host."""
    tools = []
    for r in M['rams']:
        if host not in (r['a'], r['b']):
            continue
        dirs, pin = [], None
        for pose in poses(r['a'], r['b'], n):
            f = frames(pose)
            W = lambda k, q: f[k][0] @ np.array(q) + f[k][1]
            R, t = f[host]
            a, b = R.T @ (W(r['a'], r['pa']) - t), R.T @ (W(r['b'], r['pb']) - t)
            pin, far = (a, b) if host == r['a'] else (b, a)
            dirs.append(far - pin)
        dirs = np.array(dirs)
        L_ = min(reach, np.linalg.norm(dirs, axis=1).min())
        rad = r['radius'] * 1.12 + GAP + 0.02
        ends = pin + dirs / np.linalg.norm(dirs, axis=1, keepdims=True) * L_
        q = Part('tool')
        ang = np.arctan2(dirs[:, 1], dirs[:, 2])
        a0, a1 = ang.min(), ang.max()
        if a1 - a0 > 3.1:
            ang = np.mod(ang, 2 * np.pi)
            a0, a1 = ang.min(), ang.max()
        c = np.array([pin[2], pin[1]])
        ring = lambda o, t0, t1, k: [tuple(o + rad * np.array([np.cos(t), np.sin(t)])) for t in np.linspace(t0, t1, k)]
        e0 = c + L_ * np.array([np.cos(a0), np.sin(a0)])
        e1 = c + L_ * np.array([np.cos(a1), np.sin(a1)])
        h = np.pi / 2
        outline = ring(e0, a0 - h, a0, 4) + ring(e1, a1, a1 + h, 4) + ring(c, a1 + h, a0 + 3 * h, 6)
        x0, x1 = min(pin[0], ends[:, 0].min()) - rad, max(pin[0], ends[:, 0].max()) + rad
        q.side('x', outline, x0, x1, bevel=0)
        tools += [s for _, s, _ in q.items]
    return tools


def sweep(host, other, build, n=9, extra=None):
    """Envelope `build(part)` drawn in the frame of `other`, carried into host over their relative travel."""
    q = Part('tool')
    build(q)
    tools = []
    for pose in poses(host, other, n):
        f = frames({**pose, **(extra or {})})
        (R, t), (S, u) = f[host], f[other]
        tools += [moved(s, R.T @ S, R.T @ (u - t)) for _, s, _ in q.items]
    return tools


def fixed(build):
    q = Part('tool')
    build(q)
    return [s for _, s, _ in q.items]
