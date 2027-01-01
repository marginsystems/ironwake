"""Shared access to the manifest and the generic actuator parts."""
import json, math
from pathlib import Path
import numpy as np
from kit import Part, rect, chamfer2, link_pts, ngon

ROOT = Path(__file__).resolve().parents[2]
M = json.loads((ROOT / 'cad/manifest.json').read_text())
B = M['body']
L = {l['name']: l for l in M['links']}
RAMS = {r['name']: r for r in M['rams']}
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def at(name):
    return np.array(L[name]['at'])


def pins(link):
    """Every actuator pin on a link: (point, radius, side, other end guess)."""
    out = []
    for r in M['rams']:
        if r['a'] == link:
            out.append((r['name'], np.array(r['pa']), r['radius']))
        if r['b'] == link:
            out.append((r['name'], np.array(r['pb']), r['radius']))
    return out


def eye(p, c, r, mat='frame'):
    """Rod eye around a pin along X."""
    w = r * 1.2
    p.tube(mat, c, X, r * 0.78, r * 0.4, w, ch=r * 0.08)
    with p.tagged('detail'):
        p.tube('brass', c, X, r * 0.5, r * 0.38, w + r * 0.06)


def stage_radii(r, k):
    """Outer and inner radius of the barrel bore and of each moving stage."""
    wall = r * 0.16
    bore = r - wall
    out = []
    ro = bore - 0.012 - r * 0.03
    for i in range(k):
        if i == k - 1:
            out.append((min(ro, r * 0.58) if k == 1 else ro * 0.92, 0.0))
        else:
            ri = ro - r * 0.13
            out.append((ro, ri))
            ro = ri - 0.012 - r * 0.02
    return bore, out


def ram_parts(r):
    R, k, Lb, S = r['radius'], r['stages'], r['barrel'], r['sleeve']
    bore, st = stage_radii(R, k)
    base = 1.5 * R
    name = r['shape']
    # barrel: origin at pin A, +Y along the span
    p = Part(name + '_barrel')
    eye(p, (0, 0, 0), R)
    p.cyl('frame', (0, 0.85 * R, 0), Y, R * 0.55, 0.7 * R, ch=0)
    p.lathe('frame', [(0, 1.0 * R), (R * 0.8, 1.0 * R), (R * 1.06, 1.2 * R), (R * 1.06, base), (0, base)])
    g = min(0.9 * R, (Lb - base) * 0.2)
    p.tube(r['mat'], (0, (base + Lb - g) / 2, 0), Y, R, bore, Lb - g - base)
    p.lathe('steel', [(bore, Lb - g), (R * 1.1, Lb - g), (R * 1.1, Lb - 0.15 * R), (R * 0.98, Lb), (bore, Lb)])
    with p.tagged('detail'):
        p.tube('frame', (0, base + (Lb - base) * 0.5, 0), Y, R * 1.05, R * 0.99, 0.35 * R)
        for z in (1,):
            p.rod('steel', (0, base + 0.3 * R, R * 1.22), (0, Lb - g - 0.2 * R, R * 1.22), R * 0.11)
            for y in (base + 0.3 * R, Lb - g - 0.2 * R):
                p.box('brass', (0, y, R * 1.12), (R * 0.4, R * 0.4, R * 0.45), bevel=R * 0.06)
    parts = [p]
    for i, (ro, ri) in enumerate(st):
        last = i == k - 1
        q = Part(f"{name}_{'rod' if last else f'stage{i + 1}'}")
        if last:
            eye(q, (0, 0, 0), R)
            q.cyl('frame', (0, -0.95 * R, 0), Y, max(ro * 1.15, R * 0.5), 0.6 * R, ch=R * 0.06)
            top = -1.2 * R
            q.cyl('chrome', (0, (top - S) / 2, 0), Y, ro, S + top, ch=0)
        else:
            q.tube('chrome', (0, -S / 2 - 0.1 * R, 0), Y, ro, ri, S - 0.2 * R)
            q.tube('brass', (0, -0.12 * R, 0), Y, ro + 0.008, ri, 0.24 * R)
        parts.append(q)
    return parts


def bar_part(b):
    p = Part(b['shape'])
    r, Lb = b['radius'], b['length']
    w = 0.1 if r > 0.1 else 0.08
    p.side('steel', link_pts((0, 0), (0, Lb), r * 1.25, r * 1.25), -w / 2, w / 2, bevel=0.015)
    with p.tagged('detail'):
        for y in (0, Lb):
            p.cyl('brass', (0, y, 0), X, r * 0.7, w + 0.02, ch=0)
        p.side('dark', link_pts((0, r * 1.8), (0, Lb - r * 1.8), r * 0.5, r * 0.5, 4), -w / 2 - 0.008, w / 2 + 0.008, bevel=0)
    return p
