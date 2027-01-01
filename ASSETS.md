# Assets

The code is under the MIT license in `LICENSE`. The assets below keep their own licenses.

## Sky, surfaces and street props

All from [Poly Haven](https://polyhaven.com), [CC0 1.0](https://polyhaven.com/license). `tools/assets/build.sh` fetches and prepares them. `public/world/assets.json` has the same list with more detail.

| File | Source | Authors | Changes |
| --- | --- | --- | --- |
| `public/world/sky.webp`, `sky.hdr` | [kloppenheim_07_puresky](https://polyhaven.com/a/kloppenheim_07_puresky) | Greg Zaal, Jarod Guest | Moon disc removed, clouds lifted and turned, cooled and darkened, warm glow of fires added near the horizon. Full 4096 x 2048 kept |
| `public/world/surfaces/asphalt_*.webp` | [asphalt_02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | Color, normal and ARM maps at 2048 px as WebP, height in the blue channel of the ARM map. Real size 3.0 m |
| `public/world/surfaces/broken_*.webp` | [road_damaged_2](https://polyhaven.com/a/road_damaged_2) | Dimitrios Savva | Color, normal and ARM maps at 2048 px as WebP. Real size 2.2 m |
| `public/world/surfaces/paving_*.webp` | [concrete_pavement_02](https://polyhaven.com/a/concrete_pavement_02) | Charlotte Baglioni | Color, normal and ARM maps at 1024 px as WebP. Real size 1.8 m |
| `public/world/surfaces/concrete_*.webp` | [concrete_wall_006](https://polyhaven.com/a/concrete_wall_006) | Dario Barresi, Charlotte Baglioni | Color, normal and ARM maps at 2048 px as WebP. Real size 2.0 m |
| `public/world/surfaces/facade_*.webp` | [concrete_panels](https://polyhaven.com/a/concrete_panels) | Amal Kumar | Color, normal and ARM maps at 2048 px as WebP. Real size 8.0 m |
| `public/world/surfaces/brick_*.webp` | [brick_wall_006](https://polyhaven.com/a/brick_wall_006) | Jan Burghardt | Color, normal and ARM maps at 2048 px as WebP. Real size 3.0 m |
| `public/world/surfaces/plaster_*.webp` | [worn_plaster_wall](https://polyhaven.com/a/worn_plaster_wall) | Dimitrios Savva | Color, normal and ARM maps at 2048 px as WebP. Real size 1.8 m |
| `public/world/surfaces/rubble_*.webp` | [rubble](https://polyhaven.com/a/rubble) | Amal Kumar | Color, normal and ARM maps at 2048 px as WebP. Real size 2.0 m |
| `public/world/surfaces/grit_*.webp` | [concrete_debris](https://polyhaven.com/a/concrete_debris) | Amal Kumar | Color, normal and ARM maps at 2048 px as WebP. Real size 2.0 m |
| `public/world/surfaces/scorch_*.webp` | [burned_ground_01](https://polyhaven.com/a/burned_ground_01) | Rob Tuytel | Color, normal and ARM maps at 1024 px as WebP. Real size 1.0 m |
| `public/world/surfaces/rust_*.webp` | [rusty_metal_04](https://polyhaven.com/a/rusty_metal_04) | Amal Kumar | Color, normal and ARM maps at 1024 px as WebP. Real size 2.0 m |
| `public/world/surfaces/steel_*.webp` | [metal_plate_02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | Color, normal and ARM maps at 1024 px as WebP. Real size 2.0 m |
| `public/world/surfaces/sheet_*.webp` | [rusty_corrugated_iron](https://polyhaven.com/a/rusty_corrugated_iron) | Charlotte Baglioni | Color, normal and ARM maps at 1024 px as WebP. Real size 2.0 m |
| `public/world/surfaces/shutter_*.webp` | [rusted_shutter](https://polyhaven.com/a/rusted_shutter) | Dimitrios Savva | Color, normal and ARM maps at 1024 px as WebP. Real size 1.8 m |
| `public/world/surfaces/floor_*.webp` | [concrete_floor_damaged_01](https://polyhaven.com/a/concrete_floor_damaged_01) | Rob Tuytel | Color, normal and ARM maps at 1024 px as WebP. Real size 5.0 m |
| `public/mech/detail*.webp` | [blue_metal_plate](https://polyhaven.com/a/blue_metal_plate) | Rob Tuytel | Mixed with two other metal scans into one 2048 px detail map and normal map |
| `public/mech/detail*.webp` | [rusty_metal_02](https://polyhaven.com/a/rusty_metal_02) | Rob Tuytel | Mixed with two other metal scans into one 2048 px detail map and normal map |
| `public/mech/detail*.webp` | [green_metal_rust](https://polyhaven.com/a/green_metal_rust) | Rob Tuytel | Mixed with two other metal scans into one 2048 px detail map and normal map |
| `public/world/models/barrier.glb` | [concrete_road_barrier](https://polyhaven.com/a/concrete_road_barrier) | Amal Kumar | 60,928 to 4,866 triangles, WebP textures, meshopt compression |
| `public/world/models/block.glb` | [concrete_road_barrier_02](https://polyhaven.com/a/concrete_road_barrier_02) | Amal Kumar | 23,822 to 2,858 triangles, WebP textures, meshopt compression |
| `public/world/models/drum.glb` | [Barrel_01](https://polyhaven.com/a/Barrel_01) | Jorge Camacho | WebP textures, meshopt compression |
| `public/world/models/tyre.glb` | [old_tyre](https://polyhaven.com/a/old_tyre) | MP | WebP textures, meshopt compression |
| `public/world/models/cabinet.glb` | [utility_box_02](https://polyhaven.com/a/utility_box_02) | James Ray Cock | WebP textures, meshopt compression |
| `public/world/models/hydrant.glb` | [fire_hydrant](https://polyhaven.com/a/fire_hydrant) | Gonçalo Felício | 86,316 to 3,446 triangles, WebP textures, meshopt compression |
| `public/world/models/cooler.glb` | [exterior_aircon_unit](https://polyhaven.com/a/exterior_aircon_unit) | Monsta3D | 18,986 to 3,797 triangles, WebP textures, meshopt compression |

## Cars

| File | Source | Changes | License |
| --- | --- | --- | --- |
| `public/world/models/sedan.glb` | [Fairheaven LT '80](https://sketchfab.com/3d-models/e2678da920cc4be68dbc193727919ffb) by Daniel Zhabotinsky | Badges and plates removed, meshes joined and reduced, textures reduced. Paint is recoloured and some cars are charred in the scene | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/world/models/police.glb` | [Fairheaven LT '80 Cop Cruiser](https://sketchfab.com/3d-models/61766c1e6e1e4b2b803c174f33433a74) by Daniel Zhabotinsky | As above, with flashing lights added on the roof | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## Motion

The clips in `tools/motion/source` were generated with [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) (Kimodo-SOMA-RP-v1, [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/)). `public/mech/motion.bin` is derived from `kneel-hold-s1` and `brute-walk-s1`: retimed, scaled, cleaned and fitted to the mech. The other two clips were tried and are kept as alternatives. Prompts, seeds and digests are in `tools/motion/source/sources.json`. NVIDIA does not endorse this product.

## Made for this scene

- `public/mech/mech.glb` and the files in `cad/` come from `tools/cad/build.sh`.
- `public/world/light.webp`, `fire.webp`, `floor.webp`, `floorfire.webp`, `probes.bin` and `light.json` were baked with `tools/bake/build.sh`.
- `public/fx/*.webp` are simulated fire and smoke. The simulators in `tools/fx` are adapted from [Last Rites](https://github.com/marginsystems/fighting-game), MIT.

## Code

The light probes, the offscreen targets and the mirrored view follow the [Three.js rendering kit](https://github.com/marginsystems/threejs-game-rendering), MIT, Copyright (c) 2026 Margin Systems. The project setup comes from its strict TypeScript starter, and `tools/cad/check_linkage.py` from its CAD skill, which adapts [Caldera Run](https://github.com/marginsystems/caldera-run), MIT, Copyright Margin Systems.
