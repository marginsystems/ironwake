# Playable mode

`?play=1` loads `src/play.ts` and `public/mech/kit.glb` on demand. The cinematic at the default address loads neither. `src/entry.ts` picks the side: the arcade build (`vite build --mode arcade`) opens the game by default and the cinematic at `?watch`.

Open Web Arcade serves the game in a sandboxed frame with an opaque origin, so the game uses no storage and no links that leave the frame. The credits are bundled and shown in the page. The host's overlay sits in the top left corner, so the arcade build moves the score below it. Each cleared wave reports the score through `window.OWA`.

## Shared scene

`loadScene` in `src/view/stage.ts` takes an optional `Live` object. Without it every path is the cinematic's. With it, the scripted effects of the timeline are left out, smoke and scars can be added while running, and the far skyline of the cinematic is swapped for the wider city in `src/world/outskirts.ts`. The swap happens after `buildWorld`, so the stamp of the bake stays valid. The playable clock starts 40 s after the timeline, past its last scripted light.

## Walking (`src/sim/gait.ts`, `pilot.ts`)

`tools/motion/gait.py` averages the full strides of the Kimodo clip `brute-walk-s1` into one closed loop of 48 samples: sway, bob, surge and turn of the hips, twist and lean of the chest, the swing of the left hand and the shape of a step.

The walker places its own footholds ahead of the body and reads those curves by phase. It walks at 5 m/s, backs up at 3 m/s and turns at 0.8 rad/s, with one stride every 2.2 s. The same inverse kinematics and hydraulics as in the cinematic solve the legs.

- The ankle stops at 0.4 rad, so a trailing foot rolls onto its toe hinge.
- The thigh twists only 0.3 rad. When a turn asks for more, the planted foot grinds round with the body.
- Tests hold planted feet within 3 cm and joints to less than 0.2 rad a tick.

## Kit and transformation (`tools/cad/kitspec.py`, `src/sim/kit.ts`)

The kit is 21 rigid links bolted onto the links of the mech: a dorsal body, a two-stage telescoping nose, cranked wings in two panels, canted fins, an engine nacelle with a telescoping nozzle and a turning shroud on each shin, and the arm cannon with a recoiling slide, a spinning rotor and three muzzle petals. `public/mech/kit.glb` has 25 parts: the 18 link shapes of the 21 links (the nozzle and the petal repeat), the four enemy parts `drone`, `droneFan`, `gunship` and `gunshipFan`, and three debris shards. It has 44,724 triangles on one 3072² atlas (42.5 texels per metre) with base color, occlusion-roughness-metalness and normal maps.

One number, `transform`, runs from 0 to 1 over 3 s on takeoff and back over 2.5 s on landing. Each group of joints moves over its own share of that range (`STAGES`). The joints of the mech blend from the live walking pose to the flight pose inside their limits. Nothing is hidden or swapped. `test/game.test.ts` watches every driven joint, the body and the camera through a whole sortie.

`tools/cad/kitaudit.py` measures 242 pairs of parts at 25 points of the transformation, 6,050 checks, on surface samples 12 cm apart. The smallest gap is 16 mm between the two nested stages of the nose. Mounts are left out. The distance between samples can exceed the true gap by up to about their spacing, so the audit screens for gross interference and does not prove clearance like the solid audit of the mech. The build and `test/kit.test.ts` stop when a sampled gap is 15 mm or less, a limit below the 20 mm of the mech because the nested stages of the nose and the nozzles slide inside each other.

## Flight (`src/sim/flight.ts`)

Takeoff takes 4 s and climbs to 78 m. Cruise is 44 m/s, between 28 and 70 with S and W. The airspace is an ellipse of 460 x 580 m up to 150 m, and the jet turns back by itself near its edge. The generated district under it stays below 45 m. Landing glides above the roofs to a point over the street, then drops in one accelerating fall while the body unfolds.

## Camera (`src/sim/chase.ts`)

On foot the eye is 35 m behind, 11 m to the right and 6.5 m up. It stays inside the street. When an orbit would carry it into a wall it slides along the wall and opens its angle. In flight it is 46 m behind and 20 m up. One blend carries it between the two, and it swings out to the side during the transformation.

## Combat (`src/sim/combat.ts`)

The cannon fires every 0.16 s at 260 m/s. Shots are swept against spheres around enemies and boxes around buildings. Waves of drones and gunships come from ahead. In flight, enemies hold formation ahead of the jet. The hull stops at 15%.

## City and light

Outside the probe grid the light fades over 30 m into an open-sky term with warm light from below. The district and the skyline out to 1.6 km are one mesh whose windows, fires and roofs are drawn in `src/view/play/facades.ts`. They have no baked light of their own.

## Tools

`?play=1&film` stops the clock. `ironwake.advance(seconds, controls)` steps the game and `ironwake.resume()` lets it run.
