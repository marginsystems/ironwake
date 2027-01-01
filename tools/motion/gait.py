"""Cuts one looping stride out of the Kimodo walk for the playable mode.

Uses the same clip reader, features and gains as fit.py. Every full stride of the clip (left
touchdown to left touchdown) is resampled to a common phase, averaged, mirrored for symmetry and
closed into a loop. The runtime gait in src/sim/gait.ts reads these curves by phase and places
the footholds itself. Writes src/sim/generated/gait.ts.
"""
import json
from pathlib import Path
import numpy as np

here = Path(__file__).resolve().parent
src = (here / 'fit.py').read_text().split('# ---------------------------------------------------------------- source timeline')[0]
exec(compile(src, str(here / 'fit.py'), 'exec'))

wp, g, ap = PLAN['walk'], PLAN['gain'], PLAN['arms']
walk = Clip(wp['clip'], 'travel')
F = features(walk)
K = walk.k
N = 48
ph = np.arange(N) / N

L, R = runs(walk.down('l')), runs(walk.down('r'))
starts = [a for a, _ in L if a > 5]
cycles = list(zip(starts[:-1], starts[1:]))
assert cycles, 'the clip holds no full stride'


def cyc(a):
    """Average of a per-frame signal over the strides, as a closed loop."""
    a = blur(a, 2.5)
    out = []
    for s, e in cycles:
        v = sample(a, s + (e - s) * np.r_[ph, 1.0])
        v = v - np.outer(np.r_[ph, 1.0], v[-1] - v[0])
        out.append(v[:-1])
    return np.mean(out, 0)


def sym(v, sign):
    """Make the second half the mirror of the first."""
    return 0.5 * (v + sign * np.roll(v, N // 2, 0))


def centred(v):
    return v - v.mean(0)


hip = cyc(F['hip'])
sway = sym(centred(hip[:, 0]), -1) * K * wp['sway']
bob = sym(centred(hip[:, 1]), 1) * K * wp['bob']
surge = sym(centred(hip[:, 2]), 1) * K * wp['stride']
pel, ch, hd = centred(cyc(F['pel'])), centred(cyc(F['chest'])), centred(cyc(F['head']))
M = np.array([-1, 1, -1])
pel, ch, hd = sym(pel, M), sym(ch, M), sym(hd, M)
yaw = pel[:, 0] * g['yaw'] * wp['twist']
roll = np.clip(pel[:, 2] * g['roll'], -0.06, 0.06)
lean = ch[:, 1] * g['lean']
twist = 0.3 * np.tanh((ch[:, 0] - pel[:, 0]) * g['twist'] * wp['twist'] / 0.3)
side = np.clip((ch[:, 2] - pel[:, 2]) * g['roll'] * 0.7, -0.08, 0.08)
neck = 0.3 * np.tanh((hd[:, 0] - ch[:, 0]) * 0.5 / 0.3)
nod = 0.12 * np.tanh(hd[:, 1] * 0.4 / 0.12)
lh, rh = centred(cyc(F['lhand'])), centred(cyc(F['rhand']))
hand = 0.5 * (lh + np.roll(rh, N // 2, 0) * [-1, 1, 1])
hand = hand * [0.25, 0.3, ap['swing']]
hand[:, 2] = np.clip(hand[:, 2], -0.22, 0.35)

# shape of a swing, averaged over both feet
U = np.linspace(0, 1, 25)
along, lift, pitch, duty, period, stride = [], [], [], [], [], []
for s, rs in (('l', L), ('r', R)):
    for (a0, b0), (a1, b1) in zip(rs[:-1], rs[1:]):
        if a0 < 5:
            continue
        f0 = b0 - wp['early']
        seg = F[s + 'foot'][f0:a1 + 1]
        d = seg[-1] - seg[0]
        uu = np.linspace(0, 1, len(seg))
        along.append(np.interp(U, uu, np.maximum.accumulate(np.clip(((seg - seg[0]) @ d) / (d @ d), 0, 1))))
        lift.append(np.interp(U, uu, np.maximum(seg[:, 1] - np.linspace(seg[0, 1], seg[-1, 1], len(seg)), 0)))
        pitch.append(np.interp(U, uu, np.clip(F[s + 'pitch'][f0:a1 + 1], -0.2, 0.4)))
        duty.append((f0 - a0) / (a1 - a0))
        period.append((a1 - a0) / 30)
        stride.append(d[2] * K * wp['stride'])
e = 0.5 * np.mean(along, 0) + 0.5 * ss(0.04, 0.9, U)
tail = ss(0.7, 0.95, U)
e = e * (1 - tail) + tail
e = e * ss(0, 0.12, U)
arc = np.sin(np.pi * np.minimum(1, U ** 0.85)) * (1 - 0.25 * ss(0.85, 1.0, U))
h = 0.2 * np.minimum(np.mean(lift, 0) * K, 2.0) * (1 - U ** 4) + wp['lift'] * arc
h[0] = h[-1] = 0
sp = np.mean(pitch, 0) * 0.4 * np.sin(np.pi * U)

r = lambda v: [round(float(x), 4) for x in v]
out = dict(source=wp['clip'], strides=len(cycles), samples=N, period=round(float(np.mean(period)) / wp['rate'], 3),
           stride=round(float(np.mean(stride)), 3), duty=round(float(np.mean(duty)), 3), half=wp['half'], toeOut=wp['toeOut'],
           stand=round(B['stand'] - PLAN['soften'], 3), drop=wp['drop'], lean=wp['lean'], roll=wp['roll'], impact=PLAN['impact'],
           pelvisShare=g['pelvisShare'], arm=[ap['out'], -ap['hang'], ap['fwd']], grip=ap['grip'],
           cycle=dict(sway=r(sway), bob=r(bob), surge=r(surge), yaw=r(yaw), tilt=r(roll), pitch=r(lean), twist=r(twist), side=r(side),
                      neck=r(neck), nod=r(nod), handX=r(hand[:, 0]), handY=r(hand[:, 1]), handZ=r(hand[:, 2])),
           swing=dict(along=r(e), lift=r(h), pitch=r(sp)))
(ROOT / 'src/sim/generated/gait.ts').write_text('export const GAIT = ' + json.dumps(out) + '\n')
print({k: v for k, v in out.items() if k not in ('cycle', 'swing')})
for k, v in out['cycle'].items():
    v = np.array(v)
    print(f'{k:7s} {v.min():+.3f}..{v.max():+.3f} peak at {v.argmax() / N:.2f}')
print('along', r(e[::4]))
print('lift', r(h[::4]))
