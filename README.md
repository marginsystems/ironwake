# Ironwake

A giant mech wakes in a burning city at night. A thirty-second cinematic and a playable mode, rendered in real time with Three.js. The playable mode is released on Open Web Arcade as Mech Uprising.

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

## Play

Open the same address with `?play=1`, for example `http://localhost:5173/?play=1`. You pilot the mech through the same street, fight waves of drones and gunships, and transform into a jet.

| Input | On foot | In flight |
| --- | --- | --- |
| W, S | Walk forward and back | Speed up, slow down and sink |
| A, D | Turn | Bank and turn |
| Right mouse drag | Orbit the camera | Orbit the camera |
| Mouse | Aim | |
| Hold left mouse or F | Fire the arm cannon | Fire |
| Space | Heavy stomp | Boost upward |
| T | Transform and take off | Unfold and land |
| P or Esc | Pause, restart, credits | Pause, restart, credits |
| H | Hide the controls | Hide the controls |

The arrow keys work like WASD. Without the mouse, F aims at the enemy nearest the reticle. Each enemy destroyed scores 100 points and each cleared wave 250. The hull never drops below 15% and recovers between fights.

A good route for a recording: hold F for three seconds, walk forward with W while firing, press Space, then T. In the air hold A and F, then Space, then press T and walk on with W.

`window.gameplayState()` returns a frozen snapshot with `x`, `y`, `z`, `yaw`, `cameraYaw`, `shots`, `hits`, `kills`, `wave`, `enemies`, `airborne`, `mode`, `transform`, `speed` and `t`.

`npm run build:arcade` makes the build for Open Web Arcade. It opens straight into the game, and `?watch` or the Watch film button opens the cinematic. It includes `LICENSE`, `CREDITS.txt` and `THIRD-PARTY-NOTICES.txt`.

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
npm run sortie                 # still frames of the playable mode
npm run drive                  # plays the game with real keys and mouse
```

`AGENTS.md` explains the layout and how to rebuild the mech, the motion and the light. `docs/notes.md` has the reasons and measurements. 

## Credits and license

The code is under the [MIT license](LICENSE). Sky, surfaces and props come from Poly Haven (CC0). The cars are by Daniel Zhabotinsky (CC BY 4.0). Motion was generated with NVIDIA Kimodo. `ASSETS.md` lists every source and license, and the Credits button in the game shows the same list.
