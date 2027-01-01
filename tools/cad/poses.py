"""Writes reference poses of the assembled mech for previews."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kin import assembly

ROOT = Path(__file__).resolve().parents[2]
man = json.loads((ROOT / 'cad/manifest.json').read_text())
on = dict(doors=1, vents=1, stacks=1, visor=1, gripL=0.6, gripR=0.6)
stand = dict(on, hipL=-0.25, hipR=-0.1, shinL=0.45, shinR=0.35, ankleL=-0.2, ankleR=-0.25, yokeL=0.1, yokeR=-0.1, footL=-0.1, footR=0.1,
             chest=0.08, liftL=0.18, liftR=-0.18, foreL=-0.5, foreR=-0.6, shoulderR=-0.2)
stride = dict(on, hipL=-0.8, shinL=0.9, ankleL=-0.1, hipR=0.35, shinR=0.5, ankleR=-0.3, toeR=-0.5, chest=0.2, waist=0.25,
              shoulderL=0.5, foreL=-0.6, shoulderR=-0.8, foreR=-1.3, liftL=0.2, liftR=-0.25, neck=-0.3)
crouch = dict(hipL=-1.8, shinL=1.9, ankleL=-0.3, hipR=-0.2, shinR=1.7, ankleR=0.7, toeR=-0.9, chest=0.55, shoulderR=-1.2, foreR=-0.4,
              shoulderL=-0.9, foreL=-1.2, liftL=0.3, liftR=-0.2, head=0.4, gripL=1, gripR=1)
out = {}
for name, (pose, h) in dict(stand=(stand, 9.8), stride=(stride, 9.2), crouch=(crouch, 5.8)).items():
    out[name] = [dict(shape=s, owner=o, R=R.round(6).tolist(), t=t.round(5).tolist()) for s, o, R, t in assembly(man, pose, (0, h, 0))]
(ROOT / 'tools/cad/cache').mkdir(parents=True, exist_ok=True)
(ROOT / 'tools/cad/cache/poses.json').write_text(json.dumps(out))
