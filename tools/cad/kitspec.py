"""Specification of the flight and weapon kit that the playable mode bolts onto the mech.

Same conventions as spec.py. Links hang from links of the mech or from each other. Every link of the
flight kit is modelled in its deployed pose (channel 1); channel 0 is the stowed pose on foot.
`turn` is a fixed rotation about Y between the parent and the joint.
Writes cad/kit.json and src/sim/generated/kit.ts.
"""
import json, math, sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from kin import solve, rot, assembly

ROOT = Path(__file__).resolve().parents[2]
MECH = json.loads((ROOT / 'cad/manifest.json').read_text())
X, Y, Z = [1, 0, 0], [0, 1, 0], [0, 0, 1]
r4 = lambda v: [round(float(c), 4) for c in v]

links = {}


def link(name, parent, at, axis=Y, stow=0.0, ch=None, kind='hinge', shape=None, fly=0.0, free=False, turn=0.0):
    if free:
        d, lo, hi = {'type': 'channel', 'channel': ch, 'gain': 1.0, 'offset': 0.0}, -1e6, 1e6
    elif ch:
        d = {'type': 'channel', 'channel': ch, 'gain': round(fly - stow, 4), 'offset': round(stow, 4)}
        lo, hi = min(stow, fly), max(stow, fly)
    else:
        d, lo, hi = {'type': 'input'}, 0, 0
    links[name] = dict(name=name, parent=parent, at=r4(at), axis=r4(np.asarray(axis, float) / np.linalg.norm(axis)), kind=kind,
                       lo=round(lo, 4), hi=round(hi, 4), drive=d, shape=shape or name, turn=round(turn, 5))
    return name


# In flight the chest's +Y points ahead and its -Z points up.
K = dict(
    wingRoot=[3.3, 4.6, -5.6], wingSpan=6.2, wingSweep=-4.2, wingStow=-0.68, tipFold=2.05, tipGap=0.7, tipSpan=7.5, tipLead=3.0,
    noseAt=[0.0, 10.2, -5.75], noseSlide=4.2, prowAt=[0.0, 0.0, 0.0], prowSlide=4.4, prowLen=5.2,
    finRoot=[1.2, -4.4, -6.6], finStow=-0.75,
    podAt=[1.7, -2.4, -3.4], podSlide=3.4, podR=1.3, nozzleR=1.02, exhaust=-2.1,
    cowlAt=[-1.7, 0.0, 3.9], cowlR=2.5, cowlTurn=1.6, cowlLead=0.3,
    gunAt=[-2.8, -3.4, 0.35], recoil=0.85, muzzle=7.0, petal=0.42, petalAt=[0.82, -4.6],
)

link('pack', 'chest', [0, 0, 0])
link('boom', 'pack', K['noseAt'], Y, -K['noseSlide'], 'nose', kind='slide')
link('prow', 'boom', K['prowAt'], Y, -K['prowSlide'], 'prow', kind='slide')
for s, sx in (('L', 1), ('R', -1)):
    m = lambda p: [sx * p[0], p[1], p[2]]
    link('wing' + s, 'pack', m(K['wingRoot']), Z, sx * K['wingStow'], 'wings')
    link('outer' + s, 'wing' + s, [sx * K['wingSpan'], K['wingSweep'], -K['tipGap']], Z, sx * K['tipFold'], 'tips')
    link('fin' + s, 'pack', m(K['finRoot']), Y, sx * K['finStow'], 'fins')
    link('pod' + s, 'shin' + s, m(K['podAt']))
    link('nozzle' + s, 'pod' + s, [0, 0, 0], [0, -1, 0], 0.0, 'pods', kind='slide', fly=K['podSlide'], shape='nozzle')
    link('shroud' + s, 'pod' + s, m(K['cowlAt']), Y, sx * K['cowlTurn'], 'cowls')

# Arm cannon outboard of the right forearm. Its bore runs along the forearm's -Y.
link('gun', 'foreR', K['gunAt'])
link('slide', 'gun', [0, 0, 0], Y, 0.0, 'recoil', kind='slide', fly=K['recoil'])
link('rotor', 'slide', [0, 0, 0], Y, ch='spin', free=True)
for i in range(3):
    a = i * 2 * math.pi / 3 + math.pi / 2
    rad = np.array([math.cos(a), 0, math.sin(a)])
    link(f'petal{i}', 'slide', rad * K['petalAt'][0] + [0, K['petalAt'][1], 0], X, 0.0, 'flare', fly=-K['petal'], shape='petal', turn=math.pi / 2 - a)

# The pose the mech takes in flight.
JET = dict(chest=-0.1, head=-0.45, pitch=1.6708)
for s, sx in (('L', 1), ('R', -1)):
    JET.update({'hip' + s: -0.7, 'shin' + s: 0.84, 'ankle' + s: -0.8, 'toe' + s: -1.1, 'yoke' + s: sx * 0.3, 'thigh' + s: sx * 0.3,
                'shoulder' + s: -1.62, 'lift' + s: sx * 0.2, 'arm' + s: 0.0, 'fore' + s: -1.52})

# Share of the transformation over which each group moves.
STAGES = dict(legs=[0.05, 0.5], arms=[0.1, 0.58], torso=[0.05, 0.75], cowls=[0.32, 0.6], pods=[0.55, 0.85],
              wings=[0.28, 0.62], tips=[0.48, 0.82], nose=[0.3, 0.65], prow=[0.5, 0.82], fins=[0.6, 0.92])


def stage(name, u):
    a, b = STAGES[name]
    t = min(1.0, max(0.0, (u - a) / (b - a)))
    return t * t * (3 - 2 * t)


FLY = {k: 1.0 for k in STAGES if k not in ('legs', 'arms', 'torso')}

FOES = ['drone', 'droneFan', 'gunship', 'gunshipFan', 'shard0', 'shard1', 'shard2']
FOE_DIMS = dict(droneFan=[2.3, 0.2, -0.3], gunshipFan=[4.2, 0.4, -0.6], droneGun=[0, -0.9, 2.2], gunshipGun=[1.6, -1.3, 4.6])

MATERIALS = dict(MECH['materials'])
MATERIALS['crimson'] = dict(color=[0.3, 0.025, 0.02], rough=0.4, metal=0.1, density=7850, fill=0.06)
MATERIALS['slate'] = dict(color=[0.07, 0.075, 0.085], rough=0.4, metal=0.3, density=7850, fill=0.06)
GLOWS = ['thrust', 'charge', 'nav', 'navR', 'foe', 'foeJet', 'spine', 'beacon', 'lamps']


def mark(part, text, at, right, up, facing, tall, ink='white'):
    return dict(part=part, text=text, at=at, right=right, up=up, facing=facing, tall=tall, ink=ink)


MARKS = [
    mark('wingL', '09', [2.6, -1.6, -0.4], [-1, 0, 0], [0, 1, 0], [0, 0, -1], 1.1),
    mark('wingR', 'IW', [-2.6, -1.6, -0.4], [-1, 0, 0], [0, 1, 0], [0, 0, -1], 1.1),
]

kit = dict(version=1, name='IW-09 flight kit', clearance=MECH['clearance'], dims=K, jet=JET, stages=STAGES, links=list(links.values()), rams=[],
           foes=FOES, foe=FOE_DIMS, bars=[], materials=MATERIALS, paints=['crimson', 'slate'], glows=GLOWS, body=MECH['body'], marks=MARKS,
           weights=dict(gun=1.6, slide=1.6, rotor=1.4, petal=1.3, drone=1.3, gunship=1.0, shard0=0.5, shard1=0.5, shard2=0.5, droneFan=0.6, gunshipFan=0.6))


def frames(mech_frames, ch):
    """World frames of the kit links."""
    vals = solve(links, ch)
    out = {}
    for n, l in links.items():
        R0, t0 = out[l['parent']] if l['parent'] in out else mech_frames[l['parent']]
        ax, v = np.array(l['axis']), vals[n]
        B = rot(Y, l['turn'])
        if l['kind'] == 'slide':
            R, t = B, np.array(l['at']) + ax * v
        else:
            R, t = B @ rot(ax, v), np.array(l['at'])
        out[n] = (R0 @ R, t0 + R0 @ t)
    return out


def assemble(pose, ch, R=np.eye(3), t=(0, 0, 0)):
    base = [(s, o, R @ r, R @ p + t) for s, o, r, p in assembly(MECH, pose)]
    mf = {o: (r, p) for _, o, r, p in base[:len(MECH['links'])]}
    f = frames(mf, ch)
    return base + [(l['shape'], 'kit:' + n, *f[n]) for n, l in links.items()]


STAND = dict(doors=1, visor=1, stacks=0.3, gripL=0.6, gripR=1, hipL=-0.25, hipR=-0.15, shinL=0.5, shinR=0.45, ankleL=-0.25, ankleR=-0.3,
             yokeL=0.08, yokeR=-0.08, footL=-0.08, footR=0.08, chest=0.08, liftL=0.2, liftR=-0.25, foreL=-0.5, foreR=-1.3, shoulderR=-0.3)


def group(j):
    if j.startswith(('hip', 'thigh', 'shin', 'ankle', 'toe', 'yoke', 'foot')):
        return 'legs'
    if j.startswith(('shoulder', 'lift', 'arm', 'fore')):
        return 'arms'
    return 'torso'


def morph(u):
    """Mech pose, kit channels and body pitch at share u of the transformation."""
    pose = dict(STAND)
    for j in set(STAND) | set(JET):
        if j in ('doors', 'visor', 'stacks', 'gripL', 'gripR', 'pitch'):
            continue
        a, b = STAND.get(j, 0.0), JET.get(j, 0.0)
        pose[j] = a + (b - a) * stage(group(j), u)
    pose['stacks'] = 0.3 * (1 - stage('torso', u))
    return pose, {k: stage(k, u) for k in FLY}, JET['pitch'] * stage('torso', u)


def ts(v):
    if isinstance(v, list):
        return 'Triple' if len(v) == 3 else '[number, number]'
    return 'number'


def decl(name, d):
    return f'interface {name} {{\n' + ''.join(f'  {k}: {ts(v)}\n' for k, v in d.items()) + '}\n\n'


def write():
    (ROOT / 'cad/kit.json').write_text(json.dumps(kit, indent=1) + '\n')
    body = {k: v for k, v in kit.items() if k not in ('materials', 'body', 'bars', 'rams', 'paints', 'marks', 'weights')}
    body['links'] = [[l['name'], l['parent'], l['shape'], l['kind'], l['at'], l['axis'], l['lo'], l['hi'], l['turn'],
                      l['drive'].get('channel', ''), l['drive'].get('gain', 0), l['drive'].get('offset', 0)] for l in kit['links']]
    head, tail = (Path(__file__).parent / 'kit.d.txt').read_text().split('// dims\n')
    text = head + decl('KitDims', K) + decl('FoeDims', FOE_DIMS) + tail
    (ROOT / 'src/sim/generated/kit.ts').write_text(text + 'export const KIT: Kit = ' + json.dumps(body) + '\n')


if __name__ == '__main__':
    write()
    print(len(links), 'kit links')
