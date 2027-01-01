"""Forward kinematics of the manifest, used to size actuators and to place parts for checks."""
import itertools, math
import numpy as np


def rot(axis, a):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis)
    c, s = math.cos(a), math.sin(a)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * (k @ k)


def rx(p, a):
    c, s = math.cos(a), math.sin(a)
    return np.array([p[0] * c - p[1] * s, p[0] * s + p[1] * c])


def meet(a, ra, b, rb, branch):
    d = b - a
    L = np.linalg.norm(d)
    if not abs(ra - rb) < L < ra + rb:
        raise ValueError(f'linkage cannot close: {L:.3f} not in ({abs(ra - rb):.3f}, {ra + rb:.3f})')
    x = (ra * ra - rb * rb + L * L) / (2 * L)
    h = branch * math.sqrt(max(0, ra * ra - x * x))
    return a + (d * x + np.array([-d[1], d[0]]) * h) / L


def fourbar(link, links, value):
    d = link['drive']
    other = links[d['of']]
    P = np.array(link['at'][1:])
    S = np.array(other['at'][1:]) + rx(np.array(d['crank'][1:]), value)
    q0 = np.array(d['rocker'][1:])
    Q = meet(P, np.linalg.norm(q0), S, d['coupler'], d['branch']) - P
    return math.atan2(q0[0] * Q[1] - q0[1] * Q[0], q0 @ Q)


def driven(link, links, values):
    d = link['drive']
    t = d['type']
    if t == 'follow':
        v = d.get('offset', 0) + d['gain'] * (values[d['of']] - d.get('from', 0))
    elif t == 'fourbar':
        v = fourbar(link, links, values[d['of']])
    elif t == 'channel':
        v = d.get('offset', 0) + d['gain'] * values.get(d['channel'], 0)
    else:
        v = values.get(link['name'], 0)
    return min(link['hi'], max(link['lo'], v))


def solve(links, inputs):
    values = {}
    for name, l in links.items():
        values[name] = driven(l, links, {**inputs, **values}) if l['drive']['type'] != 'input' else min(l['hi'], max(l['lo'], inputs.get(name, 0)))
    return values


def frames(links, values):
    out = {}
    for name, l in links.items():
        R0, t0 = out[l['parent']] if l['parent'] else (np.eye(3), np.zeros(3))
        ax = np.array(l['axis'], float)
        v = values[name]
        if l['kind'] == 'slide':
            R, t = np.eye(3), np.array(l['at']) + ax * v
        else:
            R, t = rot(ax, v), np.array(l['at'], float)
        out[name] = (R0 @ R, t0 + R0 @ t)
    return out


def chain(links, name):
    c = []
    while name:
        c.append(name)
        name = links[name]['parent']
    return c


def source(links, name):
    d = links[name]['drive']
    if d['type'] in ('follow', 'fourbar'):
        return source(links, d['of'])
    if d['type'] == 'channel':
        return ('channel', d['channel'])
    return ('input', name)


def span(links, a, b, n=13):
    ca, cb = chain(links, a[0]), chain(links, b[0])
    between = [k for k in ca if k not in cb] + [k for k in cb if k not in ca]
    srcs = sorted({source(links, k) for k in between})
    grids = []
    for kind, k in srcs:
        lo, hi = (0, 1) if kind == 'channel' else (links[k]['lo'], links[k]['hi'])
        grids.append(np.linspace(lo, hi, n if len(srcs) == 1 else 7))
    need = set(ca) | set(cb)
    sub = {k: v for k, v in links.items() if k in need or any(source(links, m) == source(links, k) for m in between)}
    sub = {k: v for k, v in links.items() if k in sub or any(k in chain(links, m) for m in sub)}
    out = []
    for combo in itertools.product(*grids):
        vals = solve(sub, {k: v for (_, k), v in zip(srcs, combo)})
        f = frames(sub, vals)
        pa = f[a[0]][0] @ np.array(a[1]) + f[a[0]][1]
        pb = f[b[0]][0] @ np.array(b[1]) + f[b[0]][1]
        out.append(np.linalg.norm(pa - pb))
    return min(out), max(out), out


def size_ram(lo, hi, r, name=''):
    """Barrel and sleeve lengths for a cylinder that must cover spans lo..hi."""
    lo, hi = lo - 0.01, hi + 0.01
    base, neck = 1.5 * r, 1.3 * r
    hold = max(1.3 * r, 0.08 * (hi - lo))
    barrel = lo - neck
    for k in (1, 2, 3):
        sleeve = hold + (hi - barrel) / k
        if barrel + (lo - barrel) / k - sleeve >= base:
            return dict(stages=k, barrel=round(barrel, 4), sleeve=round(sleeve, 4), lo=round(lo, 4), hi=round(hi, 4), hold=round(hold, 4))
    raise ValueError(f'{name}: no cylinder covers {lo:.2f}..{hi:.2f} with radius {r}')


def aim(d, side):
    y = d / np.linalg.norm(d)
    x = side - y * (side @ y)
    x /= np.linalg.norm(x)
    return np.stack([x, y, np.cross(x, y)], 1)


def assembly(man, inputs, root=(0, 0, 0)):
    """World frames of every drawn piece: list of (shape, owner, R, t)."""
    links = {l['name']: l for l in man['links']}
    vals = solve(links, inputs)
    f = {k: (R, t + np.asarray(root, float)) for k, (R, t) in frames(links, vals).items()}
    out = [(l['shape'], l['name'], *f[l['name']]) for l in man['links']]
    W = lambda k, p: f[k][0] @ np.array(p) + f[k][1]
    for r in man['rams']:
        a, b = W(r['a'], r['pa']), W(r['b'], r['pb'])
        d = b - a
        n = np.linalg.norm(d)
        R = aim(d, f[r['a']][0] @ np.array(r['side']))
        out.append((r['shape'] + '_barrel', r['name'], R, a))
        for s in range(1, r['stages'] + 1):
            o = r['barrel'] + (n - r['barrel']) * s / r['stages']
            out.append((r['shape'] + ('_rod' if s == r['stages'] else f'_stage{s}'), r['name'], R, a + d / n * o))
    for r in man['bars']:
        a, b = W(r['a'], r['pa']), W(r['b'], r['pb'])
        out.append((r['shape'], r['name'], aim(b - a, f[r['a']][0] @ np.array(r['side'])), a))
    return out
