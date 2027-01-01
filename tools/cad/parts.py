"""Registry of every distinct solid assembly of the mech."""
from functools import lru_cache
from build123d import Plane
from kit import Part
from common import M, ram_parts, bar_part
import leg as legs, arm as arms, hull as torso

LEFT = dict(hip=legs.hip, yoke=legs.yoke, thigh=legs.thigh, shin=legs.shin, ankle=legs.ankle, foot=legs.foot, toe=legs.toe, tasset=legs.tasset,
            shoulder=arms.shoulder, lift=arms.lift, arm=arms.arm, fore=arms.fore, wrist=arms.wrist, hand=arms.hand, finger=arms.finger,
            tip=arms.tip, thumb=arms.thumb, cowl=arms.cowl, pauldron=arms.pauldron, door=torso.door, stack=torso.stack, flank=torso.flank)
ONE = dict(pelvis=torso.pelvis, pinion=torso.pinion, waist=torso.waist, lean=torso.lean, lame0=lambda: torso.lame(0), lame1=lambda: torso.lame(1), lame2=lambda: torso.lame(2),
           chest=torso.chest, iris=torso.iris, fan=torso.fan, louver=torso.louver, neck=torso.neck, head=torso.head, visor=torso.visor,
           rocker=legs.knee_rocker, elbow=arms.elbow)


@lru_cache(None)
def generic():
    out = {}
    for r in M['rams']:
        if r['shape'] + '_barrel' not in out:
            for p in ram_parts(r):
                out[p.name] = p
    for b in M['bars']:
        if b['shape'] not in out:
            out[b['shape']] = bar_part(b)
    return out


def names():
    n = list(ONE) + [k + s for k in LEFT for s in 'LR']
    for r in M['rams']:
        for k in range(r['stages'] + 1):
            q = f"{r['shape']}_{'barrel' if k == 0 else 'rod' if k == r['stages'] else f'stage{k}'}"
            if q not in n:
                n.append(q)
    for b in M['bars']:
        if b['shape'] not in n:
            n.append(b['shape'])
    missing = {l['shape'] for l in M['links']} - set(n)
    assert not missing, missing
    return n


def make(name):
    if name in ONE:
        p = ONE[name]()
    elif name[:-1] in LEFT and name[-1] in 'LR':
        p = LEFT[name[:-1]]()
        if name[-1] == 'R':
            p.items = [(m, s.mirror(Plane.YZ), t) for m, s, t in p.items]
    else:
        p = generic()[name]
    p.name = name
    return p
