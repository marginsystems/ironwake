# Ironwake, for agents

A thirty-second cinematic: a giant mech wakes in a burning city and walks toward the camera. `?play=1` opens a playable mode in the same city, described in `docs/play.md`. Three.js, Vite, strict TypeScript, no framework. Read this file first, then the notes in `docs` on the part you change.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | the game on a local address |
| `npm run check` | types, lint, file rules, unused code, copied code, format, tests, build and its size. It passes before every pull request, and CI runs the same command |
| `npm run format` | formats every TypeScript file |
| `node --test test/world.test.ts` | one test file |
| `npm run build && npm run shots` | still frames into `shots/` |
| `npm run film` | records the scene to `shots/ironwake.mp4` |
| `npm run play` | tries the controls in a browser |
| `npm run pace` | frame times at several moments |
| `npm run build:arcade` | the build for Open Web Arcade, which opens the game by default |
| `npm run sortie` | still frames along a scripted route through the playable mode |
| `npm run drive` | plays the game with real keyboard and mouse input and checks `gameplayState()`. `npm run drive shots/live 1280x720 <address>` does it on a hosted build |
| `bash tools/cad/kitbuild.sh` | rebuilds the flight kit, the cannon and the enemies, about 3 minutes on 8 cores |
| `python tools/motion/gait.py` | cuts the looping stride for the playable mode |
| `bash tools/cad/build.sh` | rebuilds the mech and audits its clearances, about 11 minutes on 8 cores |
| `python tools/motion/fit.py` | refits the motion (needs numpy and scipy) |
| `bash tools/bake/build.sh` | rebakes the light of the city, about 3 minutes on 8 cores |
| `bash tools/assets/build.sh` | fetches and packs the Poly Haven assets |

The Python tools need [uv](https://docs.astral.sh/uv/). Run `npm run format` after a tool rewrites `src/sim/generated`.

## Where things are

| Folder | What lives there |
| --- | --- |
| `src/sim` | rig, inverse kinematics, motion, timeline, camera, lamps, debris and the layout of the city. No Three.js, no DOM, no clock, no `Math.random` |
| `src/sim/generated` | written by `tools/cad/spec.py`, `tools/cad/kitspec.py`, `tools/motion/fit.py` and `tools/motion/gait.py`. Do not edit |
| `src/world` | geometry of the city and its light atlas, shared by the scene and the bake |
| `src/view` | renderer, light, mech, city, street and effects. It reads the simulation and never changes it |
| `src/input.ts`, `src/loop.ts`, `src/main.ts`, `src/hook.ts`, `src/lens.ts` | keys, the clock, what ties the parts together, and the handle for capture tools |
| `src/play.ts`, `src/controls.ts`, `src/hud.ts`, `src/menu.ts`, `src/entry.ts`, `src/view/play` | the playable mode. Its rules are `game`, `gait`, `pilot`, `flight`, `chase`, `combat`, `arena`, `kit` and `rubble` in `src/sim` |
| `cad` | manifest, masses and clearance audit of the mech, and the same for the kit (`kit*.json`) |
| `tools/cad`, `tools/motion`, `tools/bake`, `tools/assets`, `tools/fx` | the pipelines that make `public/` |
| `test` | one test file per part, named after it |
| `tools` | the checks and the capture tools |

## Code

- Strict TypeScript only, for the game, its tests and its capture and check tools. The pipelines that make `public/` are Python.
- No `any`, no `@ts-` comment, no `eslint-disable`. Use `unknown` and narrow it when you cannot know.
- A shape used in two files, or with more than three fields, is one named type in one place. Import it with `import type`.
- No comments in TypeScript code. A reason, a measured number or a trap goes into `docs`. The Python tools keep their own comments.
- A file has at most 1,000 lines, tests and tools included. Split it by what its parts do. Only what a tool writes, in a `generated/` folder, may be longer.
- Never weaken a check or add an exception to get a change through.
- Look for an existing helper before you write one.
- A bug fix brings a test that fails without it.

## What must not change by accident

- Every moment looks the same however it is reached. `test/world.test.ts` checks it. Derive motion and effects from `t` alone.
- A change to the CAD sources needs a rebuilt mech. A change to the city's geometry or fires needs a new bake. Tests fail until then.
- After changing joint limits, refit the motion.
- The default address of `npm run build` stays the cinematic. Only `npm run build:arcade` opens the game there. The playable mode extends the shared scene only through the optional `Live` hooks in `src/view/stage.ts` and never changes the geometry or fires that the bake covers.
- New third-party assets go into `ASSETS.md` with their license.
- The budget in `tools/build-budget.json`. Raise it only with a reason in the pull request.

## Playtests

The scene is silent. Check the built scene in motion at its real size.

## Pull requests

Every change goes on a branch and through a small pull request. Say in plain words what changed for the viewer and how it was checked.
