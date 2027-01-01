"""Fits the Kimodo clips to the mech and writes the thirty-second performance.

The clips give the path of the hips, the timing and placement of every footfall, the shape of
each swing, the turn of pelvis, chest and head, and the swing of the arms. The fitter scales
lengths by the ratio of leg lengths, slows time for the size of the machine, widens the stance,
holds planted feet and the pushing fist still, and keeps every target inside the reach of the
mechanism in cad/manifest.json.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from scipy.spatial.transform import Rotation as Rot

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'tools/motion/source'
MAN = json.loads((ROOT / 'cad/manifest.json').read_text())
B = MAN['body']
LIM = {l['name']: (l['lo'], l['hi']) for l in MAN['links']}
PLAN = json.loads((ROOT / 'tools/motion/plan.json').read_text())

FPS, LENGTH = 30, PLAN['length']
N = int(LENGTH * FPS) + 1
T = np.arange(N) / FPS
LEG = B['thigh'] + B['shin']
ARM = B['upper'] + B['fore']
SIDES = (('l', 1.0), ('r', -1.0))


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, s):
    return gaussian_filter1d(np.asarray(a, float), s, axis=0, mode='nearest')


def Rx(a): return Rot.from_euler('x', a).as_matrix()
def Ry(a): return Rot.from_euler('y', a).as_matrix()
def Rz(a): return Rot.from_euler('z', a).as_matrix()


def ypr(m):
    """Inverse of Ry * Rx * Rz."""
    f = m[..., :, 2]
    yaw = np.arctan2(f[..., 0], f[..., 2])
    pitch = np.arcsin(np.clip(-f[..., 1], -1, 1))
    roll = np.arctan2(m[..., 1, 0], m[..., 1, 1])
    return np.stack([np.unwrap(yaw), pitch, roll], -1)


def mat(e):
    return Rot.from_euler('YXZ', e).as_matrix()


def runs(m, gap=4, least=5):
    e = np.diff(np.r_[0, m.astype(int), 0])
    r = [[a, b] for a, b in zip(np.where(e == 1)[0], np.where(e == -1)[0])]
    out = []
    for a, b in r:
        if out and a - out[-1][1] <= gap:
            out[-1][1] = b
        else:
            out.append([a, b])
    return [(a, b) for a, b in out if b - a >= least]


class Clip:
    def __init__(self, name, align=None):
        d = np.load(SRC / f'{name}.npz')
        self.ix = {n: i for i, n in enumerate(d['names'])}
        self.x, self.R, self.c = d['joints'].astype(float), d['rots'].astype(float), d['contacts'] > 0
        self.n = len(self.x)
        hip = self.hip()
        if align == 'travel':
            v = hip[-1] - hip[0]
            a = math.atan2(v[0], v[2])
        else:
            f = self.R[-20:, 0] @ [0, 0, 1]
            a = math.atan2(f[:, 0].mean(), f[:, 2].mean())
        M = Ry(-a)
        self.x = self.x @ M.T
        self.R = M @ self.R
        self.leg = np.linalg.norm(self['lleg'][0] - self['lshin'][0]) + np.linalg.norm(self['lshin'][0] - self['lfoot'][0])
        self.arm = np.linalg.norm(self['larm'][0] - self['lfore'][0]) + np.linalg.norm(self['lfore'][0] - self['lhand'][0])
        self.k = LEG / self.leg

    def __getitem__(self, n):
        return self.x[:, self.ix[n]]

    def rot(self, n):
        return self.R[:, self.ix[n]]

    def hip(self):
        return (self['lleg'] + self['rleg']) / 2

    def down(self, s):
        o = 0 if s == 'l' else 3
        return self.c[:, o:o + 3].any(1)


def sample(a, f):
    f = np.clip(f, 0, len(a) - 1)
    i = np.minimum(f.astype(int), len(a) - 2)
    w = (f - i).reshape((-1,) + (1,) * (a.ndim - 1))
    return a[i] * (1 - w) + a[i + 1] * w


def features(c):
    """Per-frame description of a clip, independent of where it happens."""
    hip = c.hip()
    pel = ypr(c.rot('hips'))
    # torso lean from the line hips -> neck, which is steadier than one spine joint
    up = unit(c['neck'] - hip)
    side = c.rot('chest')[:, :, 0]
    side = unit(side - up * (side * up).sum(1, keepdims=True))
    chest = np.stack([side, up, np.cross(side, up)], 2)
    ch = ypr(chest)
    ch[:, 0] = pel[:, 0] + np.angle(np.exp(1j * (ch[:, 0] - pel[:, 0])))
    hd = ypr(c.rot('head'))
    hd[:, 0] = ch[:, 0] + np.angle(np.exp(1j * (hd[:, 0] - ch[:, 0])))
    F = dict(hip=hip, pel=pel, chest=ch, head=hd)
    inv = np.transpose(chest, (0, 2, 1))
    for s, _ in SIDES:
        sh, el, ha = c[s + 'arm'], c[s + 'fore'], c[s + 'hand']
        F[s + 'hand'] = np.einsum('nij,nj->ni', inv, ha - sh) / c.arm
        F[s + 'elbow'] = np.einsum('nij,nj->ni', inv, unit(el - (sh + ha) / 2))
        F[s + 'foot'] = c[s + 'foot']
        F[s + 'knee'] = unit(c[s + 'shin'] - (c[s + 'leg'] + c[s + 'foot']) / 2)
        fw = c.rot(s + 'foot')[:, :, 2]
        F[s + 'pitch'] = np.arcsin(np.clip(-fw[:, 1], -1, 1))
        F[s + 'yaw'] = np.unwrap(np.arctan2(fw[:, 0], fw[:, 2]))
    return F


# ---------------------------------------------------------------- source timeline
rise, walk = Clip(PLAN['rise']['clip']), Clip(PLAN['walk']['clip'], 'travel')
FR, FW = features(rise), features(walk)
K = rise.k
rp, wp, g, ap = PLAN['rise'], PLAN['walk'], PLAN['gain'], PLAN['arms']

# time warp of the rise: (seconds on screen, source frame)
keys = np.array(rp['keys'], float)
fr = blur(np.interp(T, keys[:, 0], keys[:, 1]), 5)
fr[T < keys[0, 0] - 0.6] = keys[0, 1]
first, end = int(keys[0, 1]), int(keys[-1, 1])
t_of = lambda f: float(np.interp(f, fr, T))

# walk: source frames advance at a fixed rate, easing in from rest
w0, rate, ease, wf0 = wp['start'], wp['rate'] * 30, wp['ease'], wp['from']
tw = np.maximum(T - w0, 0)
fw = wf0 + np.where(tw < ease, tw * tw / (2 * ease), tw - ease / 2) * rate
assert fw.max() < walk.n - 1, f'walk clip too short: {fw.max():.0f}'
mixw = ss(w0 - 0.4, w0 + wp['blend'], T)
tw_of = lambda f: float(np.interp(f, fw, T)) if f <= fw[-1] else LENGTH + (f - fw[-1]) / rate


def both(key, s=2.0, centre_walk=False):
    a, b = sample(blur(FR[key], s), fr), sample(blur(FW[key], s), fw)
    if centre_walk:
        b = b - FW[key][wf0:].mean(0)
    m = mixw.reshape((-1,) + (1,) * (a.ndim - 1))
    return a * (1 - m) + b * m


TOE = np.array(B['toe'])
SOLE = B['ankle'] + TOE[1]


def foot_rot(yaw, pitch):
    return Ry(yaw) @ Rx(pitch)


def ankle_from(xz, yaw, pitch):
    """Ankle position when the foot rolls about its toe hinge (pitch > 0) or its heel (pitch < 0)."""
    flat = np.array([xz[0], B['ankle'], xz[1]])
    piv = TOE if pitch > 0 else np.array([0, -B['ankle'], B['heel'] * 0.8])
    return flat + Ry(yaw) @ piv - foot_rot(yaw, pitch) @ piv


def knee_of(h, a, pole):
    d = a - h
    L = np.linalg.norm(d)
    L2 = min(L, LEG - 1e-3)
    u = d / L
    x = (B['thigh'] ** 2 - B['shin'] ** 2 + L2 ** 2) / (2 * L2)
    o = unit(pole - u * (pole @ u))
    return h + u * x + o * math.sqrt(max(B['thigh'] ** 2 - x * x, 0))


def ankle_angle(k, a, yaw, pitch):
    loc = foot_rot(yaw, pitch).T @ unit(k - a)
    return -math.atan2(loc[2], loc[1])


# ---------------------------------------------------------------- hips and torso
ks = rp['kneel']
fs = 'l' if ks == 'r' else 'r'
ksx = 1.0 if ks == 'l' else -1.0

src = sample(blur(FR['hip'], 2.5), fr)
h_a, h_b = blur(FR['hip'], 2.5)[first], blur(FR['hip'], 2.5)[end]
prog = np.clip((src[:, 1] - h_a[1]) / (h_b[1] - h_a[1]), -0.05, 1.02)
STAND = B['stand'] - PLAN['soften']
hy = rp['kneelHip'] + (STAND - rp['kneelHip']) * prog
hxz = np.zeros((N, 2))
hxz[:, 0] = (src[:, 0] - h_b[0]) * K * rp['sway']
# forward travel follows the clip's own progress, stretched to the wider split of the machine's legs
zprog = 0.4 * np.clip((src[:, 2] - h_a[2]) / (h_b[2] - h_a[2]), -0.3, 1.1) + 0.6 * np.clip(prog, 0, 1)
hxz[:, 1] = (zprog - 1) * (h_b[2] - h_a[2]) * K * rp['travel']

# ---------------------------------------------------------------- footfalls
plants = {'l': [], 'r': []}
for s, sx in SIDES:
    if s == ks:
        plants[s].append(None)
    a, b = [r for r in runs(rise.down(s)) if r[1] > end][0]
    m = (max(a, first) + end) // 2
    rel = (FR[s + 'foot'][m] - h_b) * K
    plants[s].append(dict(t0=-1 if a <= first + 3 else t_of(a), t1=1e9, xz=np.array([sx * rp['frontHalf'], rel[2] + 0.5]),
                          yaw=sx * rp['frontYaw'], src=('rise', a, b)))

# walk plants, laid out from the standing feet
wplants = sorted((a, b, s, sx) for s, sx in SIDES for a, b in runs(walk.down(s)) if b > wf0)
wsrc = blur(FW['hip'], 3)
zref = wsrc[wf0, 2] + wp['shift']
xref = np.mean([FW[s + 'foot'][wf0:, 0].mean() for s in 'lr'])
SC = K * wp['stride']
wz = lambda z: (z - zref) * SC
seen = set()
for a, b, s, sx in wplants:
    if s not in seen:
        seen.add(s)
        assert a <= wf0 + 4, 'both feet must stand at the first walk frame'
        plants[s][-1].update(t1=max(w0 + 0.25, tw_of(b - wp['early'])), walk=True)
        continue
    if a > fw[-1] + 40:
        continue
    m = (a + b) // 2
    jit = (FW[s + 'foot'][m, 0] - FW[s + 'foot'][wf0:, 0].mean()) * K * 0.3
    plants[s].append(dict(t0=tw_of(a), t1=tw_of(b - wp['early']), xz=np.array([sx * wp['half'] + jit, wz(FW[s + 'foot'][m, 2]) + wp['lead']]),
                          yaw=sx * wp['toeOut'] + 0.2 * float(np.clip(FW[s + 'yaw'][m] - FW[s + 'yaw'].mean(), -0.3, 0.3)),
                          src=('walk', a, b), walk=True))

w = sample(wsrc, fw)
go = ss(w0 - 0.3, w0 + 2.0, T)
hxz[:, 1] += wz(w[:, 2]) * ss(w0 - 0.2, w0 + 2.2, T)
hxz[:, 0] = hxz[:, 0] * (1 - go) + (w[:, 0] - xref) * K * wp['sway'] * go
bob = (w[:, 1] - FW['hip'][wf0:, 1].mean()) * K * wp['bob']
hy = hy + go * (bob - wp['drop'])

pel, ch, hd = both('pel', 3, True), both('chest', 3, True), both('head', 3, True)
bias = FR['chest'][end, 1]
lean_total = np.clip((ch[:, 1] - bias * (1 - mixw)) * g['lean'], -0.1, g['maxLean']) + mixw * wp['lean']
root = np.zeros((N, 3))
root[:, 0] = (pel[:, 0] - FR['pel'][end, 0] * (1 - mixw)) * g['yaw'] * (0.5 + 0.5 * mixw) * (1 + mixw * (wp['twist'] - 1))
root[:, 1] = lean_total * g['pelvisShare']
root[:, 2] = np.clip((pel[:, 2] - FR['pel'][end, 2] * (1 - mixw)) * g['roll'], -0.06, 0.06)
torso = np.zeros((N, 5))
torso[:, 0] = 0.3 * np.tanh((ch[:, 0] - pel[:, 0]) * g['twist'] * (0.15 + mixw * (wp['twist'] - 0.15)) / 0.3)
torso[:, 1] = np.clip((ch[:, 2] - pel[:, 2]) * g['roll'] * 0.7, -0.08, 0.08)
torso[:, 2] = np.clip(lean_total * (1 - g['pelvisShare']), *LIM['chest'])
torso[:, 3] = 0.3 * np.tanh((hd[:, 0] - ch[:, 0]) * 0.5 / 0.3)
torso[:, 4] = 0.12 * np.tanh((hd[:, 1] - FR['head'][end, 1] * (1 - mixw)) * 0.4 / 0.12) - lean_total * 0.62

# ---------------------------------------------------------------- authored layers on top of the clips
NAMES = ['waist', 'lean', 'chest', 'neck', 'head']
for cue in PLAN['cues']:
    c = ss(cue['in'][0], cue['in'][1], T)
    if 'out' in cue:
        c = c * (1 - ss(cue['out'][0], cue['out'][1], T))
    for k, v in cue['add'].items():
        if k in NAMES:
            torso[:, NAMES.index(k)] += c * v
        elif k == 'y':
            hy = hy + c * v
        elif k == 'roll':
            root[:, 2] += c * v
        elif k == 'pitch':
            root[:, 1] += c * v
        elif k == 'z':
            hxz[:, 1] += c * v

steps = sorted(((p['t0'], s, p) for s in 'lr' for p in plants[s] if p and 0 < p['t0'] < LENGTH - 0.2), key=lambda q: q[0])
for t0, s, p in steps:
    dt = np.maximum(T - t0, 0)
    amp = 1.0 if p['src'][0] == 'walk' else 0.65
    hit = np.exp(-dt * 4.5) * np.sin(np.minimum(dt * 8, math.pi)) * amp
    late = np.maximum(dt - 0.08, 0)
    hy = hy - PLAN['impact'] * hit
    torso[:, 2] += 0.07 * hit
    torso[:, 1] += (0.035 if s == 'l' else -0.035) * hit
    torso[:, 4] += 0.08 * np.exp(-late * 6) * np.sin(np.minimum(late * 10, math.pi)) * amp
for i, k in enumerate(NAMES):
    torso[:, i] = np.clip(torso[:, i], *LIM[k])
hip = np.c_[hxz[:, 0], hy, hxz[:, 1]]


def hip_joint(i, sx):
    return hip[i] + mat(root[i]) @ [sx * B['hipX'], 0, 0]


# The rear leg kneels: find where its foot must stand so that the knee rests on the ground.
h0 = hip_joint(0, ksx)
drop = h0[1] - rp['kneeRest']
kx = ksx * rp['kneelHalf']
knee0 = np.array([kx, rp['kneeRest'], h0[2] - math.sqrt(max(B['thigh'] ** 2 - drop ** 2 - (kx - h0[0]) ** 2, 0.01))])
lift_a = ankle_from((0, 0), 0, rp['kneelPitch'])
dy = lift_a[1] - knee0[1]
ank0 = knee0 + [0, dy, -math.sqrt(B['shin'] ** 2 - dy ** 2)]
kn = dict(t0=-1, t1=t_of(rp['kneelRelease']), xz=np.array([kx, ank0[2] - lift_a[2]]), yaw=0.0, kneel=True, src=('rise', 0, 0))
plants[ks][0] = kn

# ---------------------------------------------------------------- feet
feet = {}
TOE_MAX = -LIM['toeL'][0] - 0.005
for s, sx in SIDES:
    P = plants[s]
    pos, yaw, pitch, toe, down = np.zeros((N, 3)), np.zeros(N), np.zeros(N), np.zeros(N), np.zeros(N)

    def held(p, t):
        if p.get('kneel'):
            return rp['kneelPitch']
        if p.get('walk'):
            return wp['roll'] * float(ss(p['t1'] - 0.8, p['t1'], t))
        return 0.0

    for i, t in enumerate(T):
        j = max([k for k, p in enumerate(P) if p['t0'] <= t] or [0])
        p = P[j]
        if t <= p['t1'] or j == len(P) - 1:
            a = held(p, t)
            pos[i], yaw[i], pitch[i], down[i] = ankle_from(p['xz'], p['yaw'], a), p['yaw'], a, 1
            toe[i] = -min(a, TOE_MAX)
            continue
        q = P[j + 1]
        u = (t - p['t1']) / (q['t0'] - p['t1'])
        a0 = held(p, p['t1'])
        A0, A1 = ankle_from(p['xz'], p['yaw'], a0), ankle_from(q['xz'], q['yaw'], 0)
        kind, fa, fb = q['src']
        F = FR if kind == 'rise' else FW
        prev = [b for (_, b) in runs((rise if kind == 'rise' else walk).down(s)) if b <= fa]
        f0 = rp['kneelRelease'] if p.get('kneel') else (prev[-1] if prev else max(0, fa - 15))
        seg = F[s + 'foot'][f0:fa + 1]
        d = seg[-1] - seg[0]
        along_ = np.maximum.accumulate(np.clip(((seg - seg[0]) @ d) / max(d @ d, 1e-6), 0, 1))
        lift = seg[:, 1] - np.linspace(seg[0, 1], seg[-1, 1], len(seg))
        uu = np.linspace(0, 1, len(seg))
        e = 0.5 * np.interp(u, uu, along_) + 0.5 * float(ss(0.04, 0.9, u))
        tail = float(ss(0.7, 0.95, u))
        e = e * (1 - tail) + tail
        shape = max(0.0, np.interp(u, uu, lift)) * K
        # a heavy step: lifted early, held, then driven down hard
        arc_ = math.sin(math.pi * min(1.0, u ** 0.85)) ** 1.0
        arc_ *= 1 - 0.25 * float(ss(0.85, 1.0, u))
        H = wp['lift'] if kind == 'walk' else rp['lift']
        h = 0.2 * min(shape, 2.0) * (1 - u ** 4) + H * arc_
        pos[i] = A0 + (A1 - A0) * e + [0, h, 0]
        yaw[i] = p['yaw'] + (q['yaw'] - p['yaw']) * float(ss(0.1, 0.9, u))
        sp = float(np.interp(u, uu, F[s + 'pitch'][f0:fa + 1]))
        pitch[i] = a0 * (1 - float(ss(0, 0.65, u))) + np.clip(sp, -0.2, 0.4) * 0.4 * math.sin(math.pi * u)
        toe[i] = -min(max(a0, 0), TOE_MAX) * (1 - float(ss(0, 0.45, u)))
    feet[s] = dict(pos=pos, yaw=yaw, pitch=pitch, toe=toe, down=down)

# ---------------------------------------------------------------- reach
REACH = math.sqrt(B['thigh'] ** 2 + B['shin'] ** 2 + 2 * B['thigh'] * B['shin'] * math.cos(0.2))
need = np.zeros(N)
for i in range(N):
    for s, sx in SIDES:
        d = hip_joint(i, sx) - feet[s]['pos'][i]
        top = math.sqrt(max(REACH ** 2 - d[0] ** 2 - d[2] ** 2, 1))
        need[i] = max(need[i], d[1] - top)
need = blur(maximum_filter1d(need, 17), 5)
hip[:, 1] -= need
print(f'hips lowered for reach by up to {need.max():.2f} m')

for s, sx in SIDES:
    f = feet[s]
    src_k = both(s + 'knee', 4)
    # the ankle has no twist, so the plane of the leg keeps to the heading of the foot
    ang = f['yaw'] + sx * 0.03 + 0.04 * np.tanh(src_k[:, 0] * 3)
    pole = np.stack([np.sin(ang), np.zeros(N), np.cos(ang)], 1)
    if s == ks:
        c = 1 - ss(kn['t1'], kn['t1'] + 1.4, T)
        pole = unit(pole * (1 - c[:, None]) + c[:, None] * unit(knee0 - (h0 + ank0) / 2))
    f['pole'] = unit(blur(pole, 3))
    f['knee'] = np.array([knee_of(hip_joint(i, sx), f['pos'][i], f['pole'][i]) for i in range(N)])
    # in the air the foot follows the shin far enough to stay inside the ankle's travel
    lim = LIM['ankleL'][1] - 0.06
    lim0 = LIM['ankleL'][0] + 0.06
    fixp = np.zeros(N)
    for i in range(N):
        if f['down'][i] < 0.5:
            a = ankle_angle(f['knee'][i], f['pos'][i], f['yaw'][i], f['pitch'][i])
            fixp[i] = a - np.clip(a, lim0, lim)
    f['pitch'] = f['pitch'] - np.where(np.abs(fixp) > np.abs(blur(fixp, 2)), fixp, blur(fixp, 2)) * (1 - f['down'])

# ---------------------------------------------------------------- upper body frames


def chest_frame(i):
    R = mat(root[i])
    p = hip[i] + R @ [0, B['waist'], 0]
    R = R @ Ry(torso[i, 0])
    p = p + R @ [0, B['chest'], 0]
    return R @ Rz(torso[i, 1]) @ Rx(torso[i, 2]), p


CF = [chest_frame(i) for i in range(N)]


def shoulder(i, sx):
    R, p = CF[i]
    return p + R @ (np.array(B['shoulder']) * [sx, 1, 1])


# ---------------------------------------------------------------- arms
arms = {}
release = 0.0
upright = ss(rp['armsFree'][0], rp['armsFree'][1], T)
proud = ss(18.0, 19.4, T) * (1 - ss(20.0, 21.4, T))
clench = ss(rp['clench'][0], rp['clench'][1], T)
for s, sx in SIDES:
    rel, elb = both(s + 'hand', 3), both(s + 'elbow', 5)
    mean = np.array([sx * ap['out'], -ap['hang'], ap['fwd']])
    walk_mean = FW[s + 'hand'][wf0:].mean(0)
    rise_end = FR[s + 'hand'][end]
    base = walk_mean * mixw[:, None] + rise_end * (1 - mixw[:, None])
    swing = (rel - base) * [0.25, 0.3, ap['swing']]
    swing[:, 2] = np.clip(swing[:, 2], -0.22, 0.35)
    target = mean + swing + proud[:, None] * [sx * ap['spread'], 0.03, 0.06]
    n = np.linalg.norm(target, axis=1, keepdims=True)
    target = target / n * np.clip(n, 0.6, 0.95)
    pos, pole = np.zeros((N, 3)), np.zeros((N, 3))
    for i in range(N):
        R, _ = CF[i]
        # heavy arms hang with gravity more than with the chest
        G = Ry(root[i, 0] + torso[i, 0]) @ Rx(0.35 * (root[i, 1] + torso[i, 2]))
        pos[i] = shoulder(i, sx) + G @ (target[i] * ARM)
        pole[i] = unit(G @ unit(elb[i] * 0.3 + np.array([sx * 0.45, 0, -1.0])))
    grip = ap['grip'] + 0.3 * proud - 0.3 * (1 - clench)
    pin = np.zeros(N)
    if s == rp['push']:
        sh = shoulder(0, sx)
        spot = np.array([sh[0] + sx * rp['fist'][0], B['fist'], sh[2] + rp['fist'][1]])
        dist = np.array([np.linalg.norm(spot - shoulder(i, sx)) for i in range(N)])
        out_i = int(np.argmax(dist > rp['pushReach']))
        assert T[out_i] > keys[0, 0], 'the fist cannot reach the ground'
        release = float(T[out_i])
        pin = 1 - ss(release, release + rp['pushBlend'], T)
        pos = pos * (1 - pin[:, None]) + spot * pin[:, None] + np.array([sx * 0.4, 1.2, 0.6]) * np.sin(math.pi * pin)[:, None]
        pole = unit(pole * (1 - pin[:, None]) + pin[:, None] * unit(np.array([sx * 0.7, 0.3, -0.7])))
        grip = grip + (1 - grip) * clench * (1 - ss(release + 0.6, release + 2.2, T))
        print(f'pushing arm: {dist[0]:.2f} m at rest, lets go at {release:.2f} s')
    else:
        # the other forearm rests over the raised knee
        spot = feet[fs]['knee'] + np.array(rp['restArm']) * [sx, 1, 1]
        r_t = t_of(rp['restRelease'])
        hold = 1 - ss(r_t, r_t + 2.4, T)
        pos = pos * (1 - hold[:, None]) + spot * hold[:, None] + np.array([sx * 0.8, 0.8, 0]) * np.sin(math.pi * hold)[:, None]
        pole = unit(pole * (1 - hold[:, None]) + hold[:, None] * unit(np.array([sx * 1.0, 0.1, -0.5])))
        grip = grip + 0.25 * clench * hold
    for i in range(N):
        if pin[i] > 0.999:
            continue
        sh = shoulder(i, sx)
        d = pos[i] - sh
        L = np.linalg.norm(d)
        pos[i] = sh + d / L * np.clip(L, ARM * 0.55, ARM * 0.96)
        pos[i, 1] = max(pos[i, 1], B['fist'] * 0.9)
    arms[s] = dict(pos=pos, pole=unit(blur(pole, 3)), grip=np.clip(grip, 0, 1), pin=pin)

# ---------------------------------------------------------------- report and write
for s, sx in SIDES:
    f = feet[s]
    flex, ank = np.zeros(N), np.zeros(N)
    for i in range(N):
        h, k, a = hip_joint(i, sx), f['knee'][i], f['pos'][i]
        flex[i] = math.acos(np.clip(unit(k - h) @ unit(a - k), -1, 1))
        ank[i] = ankle_angle(k, a, f['yaw'][i], f['pitch'][i])
    print(f'{s}: knee flex {flex.min():.2f}..{flex.max():.2f} at {T[flex.argmax()]:.1f}s (max {LIM["shinL"][1]}), '
          f'ankle {ank.min():.2f} at {T[ank.argmin()]:.1f}s .. {ank.max():.2f} at {T[ank.argmax()]:.1f}s (limit {LIM["ankleL"][1]}), lowest knee {f["knee"][:, 1].min():.2f}')
    reach = np.array([np.linalg.norm(arms[s]['pos'][i] - shoulder(i, sx)) for i in range(N)])
    print(f'   arm reach {reach.min():.2f}..{reach.max():.2f} of {ARM:.2f}')
    if '-v' in sys.argv:
        for i in range(300, N, 30):
            print(f'   t{T[i]:4.1f} flex {flex[i]:.2f} ankle {ank[i]:+.2f} hip {hip[i].round(2)} foot {f["pos"][i].round(1)} lean {root[i, 1] + torso[i, 2]:.2f}')

cols, data = [], []


def put(name, a):
    a = np.asarray(a, float).reshape(N, -1)
    cols.extend(f'{name}{j}' for j in range(a.shape[1]))
    data.append(a)


put('root', hip); put('turn', root); put('torso', torso)
for s, _ in SIDES:
    f = feet[s]
    put(s + 'foot', f['pos']); put(s + 'sole', np.c_[f['yaw'], f['pitch'], f['toe'], f['down']]); put(s + 'knee', f['pole'])
for s, _ in SIDES:
    a = arms[s]
    put(s + 'hand', a['pos']); put(s + 'elbow', a['pole']); put(s + 'grip', np.c_[a['grip'], a['pin']])
table = np.concatenate(data, 1).astype('<f4')
out = ROOT / 'public/mech'
out.mkdir(parents=True, exist_ok=True)
table.tofile(out / 'motion.bin')
events = []
for t0, s, p in steps:
    c = np.array([p['xz'][0], 0, p['xz'][1]]) + Ry(p['yaw']) @ [0, 0, 0.8]
    events.append(dict(t=round(t0, 3), side=s.upper(), at=[round(float(v), 3) for v in c], yaw=round(p['yaw'], 3),
                       power=1.0 if p['src'][0] == 'walk' else 0.65))
meta = dict(fps=FPS, frames=N, columns=cols, steps=events, release=round(release, 3), rise=keys[0, 0], stand=keys[-1, 0], walk=w0,
            sources=[rp['clip'], wp['clip']])
(ROOT / 'src/sim/generated/motion.ts').write_text('export const TRACK = ' + json.dumps(meta) + '\n')
for e in events:
    print(e)
args = [a for a in sys.argv[1:] if not a.startswith('-')]
if args:
    import pickle
    pickle.dump(dict(hip=hip, root=root, torso=torso, feet=feet, arms=arms, CF=CF, T=T), open(args[0], 'wb'))
