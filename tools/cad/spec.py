"""The one dimensional specification of the mech.

Writes cad/manifest.json (metres, radians, Y up, +Z forward, +X is the machine's left) and the
same numbers as src/sim/generated/mech.ts. Every link turns about one axis or slides along one.
In the rest pose every link frame is aligned with the machine frame and limbs hang straight down.
"""
import json, sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from kin import fourbar, size_ram, span, rx, meet

ROOT = Path(__file__).resolve().parents[2]

BODY = dict(
    hipX=2.4, thigh=4.2, shin=4.4, ankle=1.5,
    toe=[0, -1.05, 1.9], heel=-1.7, tip=3.3, footHalf=1.45, kneePad=1.3,
    waist=1.25, chest=0.75,
    shoulder=[5.0, 3.7, -0.2], upper=3.9, fore=3.9, fist=2.1,
    neck=[0, 5.0, 1.45], head=0.5,
)
BODY['stand'] = round(BODY['thigh'] + BODY['shin'] + BODY['ankle'], 4)

MATERIALS = {
    'armor': dict(color=[0.2, 0.205, 0.2], rough=0.42, metal=0.0, density=7850, fill=0.06),
    'accent': dict(color=[0.42, 0.085, 0.02], rough=0.44, metal=0.0, density=7850, fill=0.06),
    'dark': dict(color=[0.045, 0.05, 0.056], rough=0.45, metal=0.3, density=7850, fill=0.06),
    'bone': dict(color=[0.4, 0.38, 0.33], rough=0.45, metal=0.0, density=7850, fill=0.06),
    'frame': dict(color=[0.15, 0.155, 0.16], rough=0.38, metal=0.9, density=7850, fill=0.08),
    'steel': dict(color=[0.55, 0.56, 0.57], rough=0.3, metal=1.0, density=7850, fill=0.4),
    'chrome': dict(color=[0.88, 0.89, 0.9], rough=0.1, metal=1.0, density=7850, fill=0.8),
    'brass': dict(color=[0.75, 0.52, 0.25], rough=0.3, metal=1.0, density=8500, fill=0.4),
    'rubber': dict(color=[0.022, 0.022, 0.024], rough=0.72, metal=0.0, density=1200, fill=0.6),
    'hazard': dict(color=[0.7, 0.42, 0.03], rough=0.5, metal=0.0, density=7850, fill=0.06),
    'glass': dict(color=[0.015, 0.02, 0.025], rough=0.06, metal=0.5, density=2500, fill=0.2),
    'glow': dict(color=[0.05, 0.05, 0.05], rough=0.25, metal=0.0, density=2500, fill=0.2),
}
GLOWS = ['core', 'spine', 'legs', 'arms', 'shoulders', 'vents', 'eyes', 'lamps', 'beacon']

X, Y, Z = [1, 0, 0], [0, 1, 0], [0, 0, 1]
links, rams, bars, vents, lamps, colliders = {}, [], [], [], [], []
r4 = lambda v: [round(float(c), 4) for c in v]


def link(name, parent, at, axis, lo, hi, drive=None, kind='hinge', shape=None):
    links[name] = dict(name=name, parent=parent, at=r4(at), axis=r4(np.asarray(axis, float) / np.linalg.norm(axis)), kind=kind,
                       lo=round(lo, 4), hi=round(hi, 4), drive=drive or {'type': 'input'}, shape=shape or name)
    return name


def follow(of, gain, offset=0.0, start=0.0):
    return {'type': 'follow', 'of': of, 'gain': gain, 'offset': offset, 'from': start}


def channel(ch, gain, offset=0.0):
    return {'type': 'channel', 'channel': ch, 'gain': gain, 'offset': offset}


def gate(name, parent, at, axis, travel, ch, shape=None, kind='hinge'):
    return link(name, parent, at, axis, min(0, travel), max(0, travel), channel(ch, travel), kind, shape)


def ram(name, a, pa, b, pb, r, side=X, shape=None, mat='dark'):
    lo, hi, _ = span(links, (a, pa), (b, pb))
    s = size_ram(lo, hi, r, name)
    rams.append(dict(name=name, a=a, pa=r4(pa), b=b, pb=r4(pb), side=r4(side), radius=r, shape=shape or name, mat=mat, **s))


def bar(name, a, pa, b, pb, length, r, side=X, shape=None):
    bars.append(dict(name=name, a=a, pa=r4(pa), b=b, pb=r4(pb), side=r4(side), length=round(length, 4), radius=r, shape=shape or name))


def four(name, parent, of, g, shape):
    """Rocker hinged at P on `parent`, coupled to crank pin S on its sibling `of`. P and S are (y, z) about the pivot of `of`."""
    o = links[of]
    P, S = np.array(g['P'], float), np.array(g['S'], float)
    q0 = meet(P, g['l1'], rx(S, 0.5 * (o['lo'] + o['hi'])), g['l2'], g['branch']) - P
    d = {'type': 'fourbar', 'of': of, 'crank': r4([0, *S]), 'rocker': r4([0, *q0]), 'coupler': round(g['l2'], 4), 'branch': g['branch']}
    link(name, parent, [0, o['at'][1] + P[0], o['at'][2] + P[1]], X, -3, 3, d, shape=shape)
    angs = [fourbar(links[name], links, v) for v in np.linspace(o['lo'], o['hi'], 80)]
    links[name]['lo'], links[name]['hi'] = round(min(angs) - 0.01, 4), round(max(angs) + 0.01, 4)
    return q0


def linkage(k, flip=1, C=(3.0, 1.0), planes=(0.66, 0.8, 0.95)):
    """A four-bar found by search for 0.05..2.15 rad of flexion. flip=-1 mirrors it for the elbow."""
    f = lambda p: (round(p[0] * k, 4), round(p[1] * k * flip, 4))
    return dict(P=f((0.648, 0.04)), S=f((0.333, 0.578)), l1=round(1.096 * k, 4), l2=round(0.772 * k, 4), branch=-flip,
                C=(C[0], C[1] * flip), planes=planes)


KNEE = linkage(1.0, 1, (3.05, 1.05), (0.68, 0.83, 0.99))
ELBOW = linkage(0.72, -1, (2.45, 0.78), (0.5, 0.62, 0.75))

B = BODY
link('pelvis', None, [0, 0, 0], Y, 0, 0)
link('waist', 'pelvis', [0, B['waist'], 0], Y, -0.5, 0.5)
link('lean', 'waist', [0, B['chest'], 0], Z, -0.14, 0.14)
link('chest', 'lean', [0, 0, 0], X, -0.2, 0.55)
link('neck', 'chest', B['neck'], Y, -0.8, 0.8)
link('head', 'neck', [0, B['head'], 0], X, -0.5, 0.55)

# Slew drive of the waist: a pinion on the pelvis meshes with the ring gear under the waist.
GEAR = dict(ring=1.7, pinion=0.34, teeth=60, y=-0.12)
link('pinion', 'pelvis', [0, B['waist'] + GEAR['y'], -(GEAR['ring'] + GEAR['pinion'])], Y, -10, 10, follow('waist', -GEAR['ring'] / GEAR['pinion']))

CORE = [0, 2.9, 2.75]
for s, sx in (('L', 1), ('R', -1)):
    ram('back' + s, 'waist', [sx * 1.15, -0.5, -1.95], 'chest', [sx * 1.25, 2.0, -2.35], 0.25, shape='back')
    ram('gut' + s, 'waist', [sx * 1.35, -0.55, 1.55], 'chest', [sx * 1.55, 1.75, 2.05], 0.2, shape='gut')

# Abdominal lames share the pitch axis of the chest and take a part of its angle.
for i, g in enumerate((0.3, 0.55, 0.8)):
    link(f'lame{i}', 'lean', [0, 0, 0], X, -0.3, 0.6, follow('chest', g))

link('iris', 'chest', CORE, Z, -1e6, 1e6, channel('iris', 1.0))
lamps.append(dict(link='chest', at=[0, CORE[1], CORE[2] + 1.0], glow='core'))
for s, sx in (('L', 1), ('R', -1)):
    gate('door' + s, 'chest', [0, CORE[1], CORE[2] + 0.5], [sx, 0, 0], 1.15, 'doors', kind='slide')
    link('fan' + s, 'chest', [sx * 2.0, 3.0, -3.75], Z, -1e6, 1e6, channel('fans', float(sx)), shape='fan')
    for i in range(4):
        gate(f'louver{s}{i}', 'chest', [sx * 3.05, 5.62, -0.2 - 0.5 * i], X, 1.0, 'vents', shape='louver')
    vents.append(dict(link='chest', at=r4([sx * 3.05, 5.8, -1.2]), dir=r4([sx * 0.3, 0.93, -0.2]), size=1.1))
    ax = np.array([sx * 0.25, 0.93, -0.27]); ax /= np.linalg.norm(ax)
    gate('stack' + s, 'chest', [sx * 1.0, 4.6, -2.7], ax, 1.1, 'stacks', kind='slide')
    vents.append(dict(link='stack' + s, at=r4(ax * 2.6), dir=r4(ax), size=1.4))
    gate('flank' + s, 'chest', [sx * 3.25, 2.35, 1.5], Y, -sx * 0.7, 'vents')
    vents.append(dict(link='chest', at=r4([sx * 3.3, 2.35, 0.5]), dir=r4([sx * 0.93, -0.25, -0.25]), size=1.0))
    lamps.append(dict(link='chest', at=r4([sx * 2.85, 4.9, 3.3]), glow='lamps'))

gate('visor', 'head', [0, 0.95, 1.0], X, -0.75, 'visor')
lamps.append(dict(link='head', at=[0, 0.9, 2.4], glow='eyes'))

for s, sx in (('L', 1), ('R', -1)):
    m = lambda x, y, z: [sx * x, y, z]
    lim = lambda lo, hi: (lo, hi) if sx > 0 else (-hi, -lo)
    link('hip' + s, 'pelvis', m(B['hipX'], 0, 0), X, -2.0, 0.55)
    link('yoke' + s, 'hip' + s, [0, 0, 0], Z, *lim(-0.2, 0.4))
    link('thigh' + s, 'yoke' + s, [0, 0, 0], Y, -0.3, 0.3)
    link('shin' + s, 'thigh' + s, [0, -B['thigh'], 0], X, 0.05, 2.0)
    link('ankle' + s, 'shin' + s, [0, -B['shin'], 0], X, -0.85, 0.4)
    link('foot' + s, 'ankle' + s, [0, 0, 0], Z, -0.28, 0.28)
    link('toe' + s, 'foot' + s, B['toe'], X, -1.15, 0.2)

    q = four('rocker' + s, 'thigh' + s, 'shin' + s, KNEE, 'rocker')
    cx = KNEE['planes'][1]
    for k, o in (('o', 1), ('i', -1)):
        bar(f'coupler{s}{k}', 'rocker' + s, [o * cx, *q], 'shin' + s, [o * cx, *KNEE['S']], KNEE['l2'], 0.12, shape='coupler')
        ram(f'knee{s}{k}', 'thigh' + s, [o * 0.3, -B['thigh'] + KNEE['C'][0], KNEE['C'][1]], 'rocker' + s, [o * 0.3, *q], 0.21, shape='knee', mat='dark')
        ram(f'calf{s}{k}', 'shin' + s, [o * 0.55, -B['shin'] + 3.0, -1.4], 'foot' + s, [o * 0.55, -0.15, -1.35], 0.21, shape='calf')
        ram(f'toeRam{s}{k}', 'foot' + s, [o * 0.95, B['toe'][1] + 0.62, B['toe'][2] - 1.3], 'toe' + s, [o * 0.95, 0.5, 0.3], 0.1, shape='toeRam')
    link('tasset' + s, 'hip' + s, m(1.25, 0.75, 0), Z, *lim(0, 0.45), follow('yoke' + s, 1.0))
    vents.append(dict(link='shin' + s, at=r4(m(1.3, -2.0, -0.3)), dir=r4(m(0.9, -0.3, -0.3)), size=0.65))

    link('shoulder' + s, 'chest', m(*B['shoulder']), X, -2.7, 1.0)
    link('lift' + s, 'shoulder' + s, [0, 0, 0], Z, *lim(-0.4, 1.5))
    link('arm' + s, 'lift' + s, [0, 0, 0], Y, -1.7, 1.7)
    link('fore' + s, 'arm' + s, [0, -B['upper'], 0], X, -1.95, -0.05)
    link('wrist' + s, 'fore' + s, [0, -B['fore'], 0], Y, -1.7, 1.7)
    link('hand' + s, 'wrist' + s, [0, 0, 0], Z, *lim(-1.2, 1.0))
    link('cowl' + s, 'chest', m(*B['shoulder']), X, -1.2, 0.6, follow('shoulder' + s, 0.35))
    link('pauldron' + s, 'cowl' + s, m(-0.6, 1.5, 0), Z, *lim(0, 0.75), follow('lift' + s, 0.5))
    q = four('elbow' + s, 'arm' + s, 'fore' + s, ELBOW, 'elbow')
    cx = ELBOW['planes'][1]
    for k, o in (('o', 1), ('i', -1)):
        bar(f'elbowBar{s}{k}', 'elbow' + s, [o * cx, *q], 'fore' + s, [o * cx, *ELBOW['S']], ELBOW['l2'], 0.09, shape='elbowBar')
    ram('triceps' + s, 'arm' + s, [0, -B['upper'] + ELBOW['C'][0], ELBOW['C'][1]], 'elbow' + s, [0, *q], 0.2, shape='triceps', mat='dark')
    for i, z in enumerate((-0.58, 0.0, 0.58)):
        link(f'finger{s}{i}', 'hand' + s, m(0.1, -1.7, z), Z, *lim(-1.6, 0.1), channel('grip' + s, -sx * 1.3, -sx * 0.2), shape='finger' + s)
        link(f'tip{s}{i}', f'finger{s}{i}', [0, -0.8, 0], Z, *lim(-1.7, 0.1), channel('grip' + s, -sx * 1.35, -sx * 0.25), shape='tip' + s)
    link('thumb' + s, 'hand' + s, m(-0.25, -0.85, 0.95), X, -0.9, 0.4, channel('grip' + s, 0.9, -0.7), shape='thumb' + s)
    vents.append(dict(link='pauldron' + s, at=r4(m(1.2, -0.6, -2.1)), dir=r4(m(0.45, 0.35, -0.82)), size=0.8))

for s in 'LR':
    colliders += [
        dict(link='thigh' + s, a=[0, -1.2, 0], b=[0, -B['thigh'], 0], r=1.1),
        dict(link='shin' + s, a=[0, -0.3, 0], b=[0, -B['shin'] + 0.4, 0], r=1.1),
        dict(link='foot' + s, a=[0, -0.8, -1.0], b=[0, -0.9, 2.4], r=0.6),
        dict(link='arm' + s, a=[0, -0.8, 0], b=[0, -B['upper'], 0], r=0.75),
        dict(link='fore' + s, a=[0, -0.3, 0], b=[0, -B['fore'], 0], r=0.95),
        dict(link='hand' + s, a=[0, -0.6, 0], b=[0, -1.6, 0], r=0.55),
    ]
colliders += [dict(link='chest', a=[-1.5, 3.1, 0.3], b=[1.5, 3.1, 0.3], r=2.4), dict(link='pelvis', a=[-1.0, 0.2, 0], b=[1.0, 0.2, 0], r=1.3),
              dict(link='head', a=[0, 0.9, 0.2], b=[0, 0.9, 0.9], r=0.95)]

manifest = dict(version=1, name='IW-09', units='metres, radians, kilograms', frame='Y up, +Z forward, +X left. CAD millimetres = (1000x, -1000z, 1000y)',
                clearance=0.02, body=BODY, gear=GEAR, core=CORE, knee=KNEE, elbow=ELBOW, materials=MATERIALS, glows=GLOWS,
                links=list(links.values()), rams=rams, bars=bars, vents=vents, lamps=lamps, colliders=colliders)


def write():
    mass = ROOT / 'cad/mass.json'
    if mass.exists():
        manifest['mass'] = json.loads(mass.read_text())
    (ROOT / 'cad').mkdir(exist_ok=True)
    (ROOT / 'cad/manifest.json').write_text(json.dumps(manifest, indent=1) + '\n')
    out = ROOT / 'src/sim/generated/mech.ts'
    out.parent.mkdir(parents=True, exist_ok=True)
    body = {k: v for k, v in manifest.items() if k not in ('materials', 'units', 'frame', 'knee', 'elbow', 'core')}
    out.write_text((Path(__file__).parent / 'manifest.d.txt').read_text() + 'export const MECH: Manifest = ' + json.dumps(body) + '\n')


if __name__ == '__main__':
    seen = set()
    for r in rams:
        if r['shape'] in seen:
            continue
        seen.add(r['shape'])
        print(f"{r['name']:12s} {r['lo']:.2f}..{r['hi']:.2f} ratio {r['hi'] / r['lo']:.2f} stages {r['stages']} barrel {r['barrel']:.2f} sleeve {r['sleeve']:.2f}")
    write()
    print(len(links), 'links', len(rams), 'rams', len(bars), 'bars')
