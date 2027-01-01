# Notes

What the code cannot say by itself: reasons, measured numbers and traps.

## Frame and time

Metres, Y up. The street runs along Z. The mech kneels near the origin and walks toward +Z. +X is its left.

Everything on screen is a pure function of the time `t` between 0 and 30 s. `pose(world, t)` in `src/sim/world.ts` sets joints, lights, camera and lamps for that moment, so scrubbing, looping and recording give the same picture. The clock advances in 60 ticks a second and draws between ticks. After a stall it catches up by at most a tenth of a second.

## Timeline

| Seconds | What happens |
| --- | --- |
| 0 to 2.6 | The mech kneels dormant in the ruins |
| 2.6 | Beacon |
| 3.4 to 5 | Core doors slide open, the core ignites at 4.0 |
| 5.0, 5.8, 6.5, 7.2 | Spine, legs, arms and shoulders light up |
| 8.1, 8.9 | Visor lifts, eyes ignite |
| 10.0 to 10.5 | Stacks rise, vents open, steam blasts |
| 11.6 to 19.8 | It pushes up off its right fist (lets go at 13.4), steps at 17.43 and stands |
| 20.2 to 30 | Walk. Footfalls at 22.4, 24.2, 25.8, 27.47 and 29.07 |

`WAKE` in `src/sim/systems.ts` holds the first half. The rest comes from `tools/motion/plan.json`.

## The machine (`tools/cad`, `cad/`, `src/sim/rig.ts`)

IW-09 stands about 20 m tall, with hips at 10.1 m. `tools/cad/spec.py` is the one specification. It writes `cad/manifest.json` and the same numbers as `src/sim/generated/mech.ts`.

- 78 links, each a hinge or a slide with hard stops. 31 joints are driven by the motion, 32 by channels (doors, iris, fans, louvers, stacks, visor, fingers), 10 follow another joint and 4 are four-bar rockers.
- Knees and elbows are driven through a four-bar linkage, which keeps leverage over nearly 2 rad of flexion. The linkage was found by search. `check_linkage.py` samples 177 poses of each.
- 18 hydraulic cylinders. `size_ram` measures the span over the whole travel of the joints between the two pins and picks one or two stages, so that sleeves always overlap. Cylinders are aimed between their real pins every frame.
- Armor follows the joints it covers: abdominal lames share the pitch axis of the chest, pauldrons take part of the shoulder angles, tassets swing out with the thighs. A pinion drives the ring gear of the waist at 5:1.
- `clear.py` carves pockets into housings along the swept path of cylinders and neighbouring links.
- Mass comes from the volume of the solids, steel density and a fill factor for hollow shells: 317 t in total. `cad/mass.json` has centre of mass and inertia per part.

Doors, visor, stacks and vents travel to their hard stops. On arrival they rebound a few percent back into their travel and settle, since a stop cannot be overshot.

The machine is moved kinematically. There is no force solver behind the joints, because the shot has to repeat exactly.

### Clearance audit

`tools/cad/audit.py` runs exact boolean intersections and distance queries on the STEP solids: 471 checks over knees, elbows, ankles, toes, doors, stacks, fans, fingers, torso, visor and iris, on both sides. None overlap. The smallest gap is 17 mm between upper arm and forearm at full elbow flexion, against a design margin of 20 mm. Pins, shafts, clevis ears and hoses mate by design and are left out. Hips, shoulders, wrists and the lames are not part of the solid audit. The capsules in the manifest keep arms, legs and chest apart over the whole performance, with 0.46 m to spare.

### Model

`public/mech/mech.glb` has one node per rigid part with its origin on the pivot: 78 parts, 114,677 unique and 160,044 drawn triangles. All parts share one 4096² atlas (57.5 texels per metre) with base color, occlusion-roughness-metalness and normal maps. Cycles bakes occlusion per part at 0.35 m and 2.5 m. A 2048² triplanar detail map adds close-up grain. The `_GLOW` attribute names the light circuit of each vertex. `src/view/actors.ts` joins every part into one rigidly skinned mesh, so the mech is a single draw call. Three axis markers in the file are checked on load.

## Motion (`tools/motion`, `src/sim/motion.ts`, `ik.ts`)

`fit.py` takes two Kimodo clips. They give the path of the hips, the timing and placement of footfalls, the shape of each swing, the turn of pelvis, chest and head, and the swing of the arms. Lengths scale by the ratio of leg lengths. The rise is stretched from 2 s to 8.2 s and the walk plays at half speed. The fitter widens the stance, adds the drop of the hips on each impact and keeps every target inside the reach of the mechanism.

`motion.bin` holds targets at 30 frames a second. The solver turns them into joint angles at run time. The ankle has pitch and roll but no twist, so the knee axis is kept perpendicular to the forward axis of the sole, pitch included. Using the level heading instead let planted toes slide up to 36 cm. With the pitched axis they stay within 1 cm.

## Camera (`src/sim/camera.ts`)

Eleven cuts. Eye and target can be fixed in the world or follow a smoothed track of the hips, head, core or fist. Cuts during the walk are tied to footfalls. Shake falls off with distance and time. On screens narrower than 16:9 the vertical angle opens to keep the width.

## City and light (`src/world`, `tools/bake`, `src/view/light.ts`)

The city is generated at load from `src/sim/site.ts`. Each building is a grid of 4 m bays and 3.8 m storeys, cut by a blast and a slope. Broken wall stubs leave out their underside, which rests on the wall below. Large faces (`shell`) get rectangles in a 2048² light atlas at about 8 texels per metre. Small pieces (`trim`) and props sample the probes.

`tools/bake/build.sh` bakes with Cycles, 96 samples and 3 diffuse bounces, in about three minutes on eight cores:

- base: sky light, direct and bounced, plus the bounce of the moon. Direct moonlight stays live with a 4096² shadow map.
- fire: direct and bounced light of 33 fires, kept apart so the scene can make them flicker.

Receivers are the atlas, a 256 x 960 map of the street (80 x 300 m) and 11 x 10 x 34 probes, 3.4 x 3 x 3.5 m apart, from (-17, 0.6, -40) to (17, 27.6, 75.5). Six hemispheres per probe become a mean, a direction and a directional term. `tools/bake/encode.py` describes the packing. `light.json` carries a stamp of the geometry and fires, and a test fails when the bake is stale.

Sixteen live lights are chosen each frame. Fires and signals are ranked by their steady power, and lights near the cutoff fade in, so flicker never swaps them. On static surfaces fires add only highlights, since their diffuse light is baked. On the mech they light fully, dimmed by baked occlusion and by a rough test of whether the body stands in the way. Police lights, lamps, sparks and the mech's own lights add a local bounce term that follows their strength.

## Rendering (`src/view`)

Main view and mirrored street view render into full resolution half float targets with 4x MSAA. Without 4x support they render at twice the size. The mirrored view uses an oblique near plane, which avoids a second set of shaders for clipping. Pixel ratio is capped at 2 and at 2560 pixels across.

Order: shadows, mirror, scene, volumetric light at half resolution, fire, smoke and sparks, bloom, then depth of field, tone mapping and grade. The sky keeps all 4096 x 2048 pixels. The visible dome is darkened and given contrast at run time, apart from the light it casts.

Volumetric light marches 28 steps through the moon's shadow map and the two headlamp beams, and integrates the glow around each live light in closed form.

Fire and smoke are flipbooks from fluid simulations. Smoke carries light from six sides and is sorted back to front every frame. Puffs, sparks and embers move in closed form from their birth time. Debris is simulated once at load in fixed steps and played back.

## Performance

Measured over the whole thirty seconds on an NVIDIA A10G in Chrome on Windows at 1920 x 1080 without a frame limit: 164 frames a second, median frame 5.9 ms, 99% under 11.5 ms, worst 35 ms. About 290 draw calls and 1.5 million triangles a frame across all passes, 2 GB of graphics memory, 39 shader programs. Loading took 17 s there.

## Build size

The budget is 70 MB. The build is about 64 MB: 33 MB of scanned surfaces, 14 MB for the mech, 6 MB for the kit of the playable mode, 7 MB of props.

## Capture

`?film` stops the clock and exposes `window.ironwake` for the tools. `?t=12` opens paused at that second. `tools/shots.ts` takes a list such as `4,11.5;0/10/30;0/8/0;50` (time, then optional eye, target and angle). `k.tune(name, values)` changes exposure, fog, grade and light gains while looking.
