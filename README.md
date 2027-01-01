# Ironwake

A giant mech wakes in a burning city at night. A thirty-second cinematic rendered in real time with Three.js.

![The mech standing in the burning street](docs/cover.jpg)

## Watch

```sh
npm install
npm run dev
```

| Input | Action |
| --- | --- |
| Space, K or click | Pause and play |
| Left and right arrows | Two seconds back or forward |
| Up and down arrows | Previous or next shot |
| R or Home | Start over |
| H | Hide the controls |
| Drag the timeline | Scrub |

`?t=12` opens paused at second 12. The scene is silent and loops.

## What is in it

- **A machine built in CAD.** IW-09 is 20 m tall and weighs about 320 tonnes. Its 78 rigid links, 18 hydraulic cylinders and four-bar knee and elbow linkages come from one parametric specification. Armor plates follow the joints they cover, and the travel of the mechanisms is checked for clearance on the CAD solids.
- **Motion from NVIDIA Kimodo.** Generated clips of a person rising from one knee and walking heavily are slowed, scaled and fitted to the mech. Inverse kinematics keeps its feet planted.
- **Light baked in Blender Cycles.** Sky and fire light are baked into a light atlas and a grid of directional probes, then combined with live moonlight, shadows and flickering lights.
- **Effects.** Simulated fire and smoke, steam jets, dust, embers, sparks, volumetric light, flashing emergency lights and wet streets that reflect the scene. Every step cracks the asphalt, throws debris and shakes the camera.
- **The same shot every time.** Eleven camera cuts on a fixed timeline. Every frame depends only on the time.

## Develop

```sh
npm run check                  # types, lint, tests, build
npm run build && npm run shots # still frames into shots/
npm run film                   # records shots/ironwake.mp4 (needs ffmpeg)
npm run play                   # tries the controls in a browser
```

`AGENTS.md` explains the layout and how to rebuild the mech, the motion and the light. `docs/notes.md` has the reasons and measurements. `ASSETS.md` lists sources and licenses.
