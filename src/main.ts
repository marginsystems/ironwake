import { wantsGame } from './entry.ts'
import type { Hook, Report } from './hook.ts'
import { command } from './input.ts'
import type { Command } from './input.ts'
import { fixedView, tune } from './lens.ts'
import { createClock } from './loop.ts'
import { filmMenu } from './menu.ts'
import { CUTS, cutAt } from './sim/camera.ts'
import { STEP } from './sim/math.ts'
import { LENGTH } from './sim/motion.ts'
import type { Shot } from './sim/types.ts'
import { createWorld, pose, seek, step } from './sim/world.ts'
import { loadScene } from './view/stage.ts'

function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector)
  if (!(element instanceof type)) throw Error(`The page has no ${selector}`)
  return element
}

const canvas = find('#game', HTMLCanvasElement)
const status = find('#status', HTMLParagraphElement)
const bar = find('#bar', HTMLDivElement)
const fill = find('#fill', HTMLDivElement)
const play = find('#play', HTMLButtonElement)
const track = find('#track', HTMLDivElement)
const head = find('#head', HTMLDivElement)
const time = find('#time', HTMLSpanElement)
const title = find('#title', HTMLDivElement)
const query = new URLSearchParams(location.search)
const film = query.has('film')
const arcade = import.meta.env.MODE === 'arcade'

async function start(): Promise<void> {
  if (wantsGame(query, arcade)) {
    const { startPlay } = await import('./play.ts')
    return startPlay(canvas, (k) => (fill.style.width = `${Math.round(k * 100)}%`), query, arcade)
  }
  if (arcade && !film) filmMenu(arcade)
  const loaded = await loadScene(canvas, import.meta.env.BASE_URL, (k) => {
    fill.style.width = `${Math.round(k * 100)}%`
  })
  const world = createWorld(loaded.motion, loaded.world.fires)
  const ratio = (): number => (film ? 1 : Math.min(devicePixelRatio, 2, Math.max(1, 2560 / innerWidth)))
  const fit = (): [number, number] => [Math.round(innerWidth * ratio()), Math.round(innerHeight * ratio())]
  const stage = loaded.stage(world)
  stage.resize(...fit())
  const clock = createClock()
  let playing = !film && !query.has('t')
  let view: Shot | undefined
  let dirty = true
  seek(world, Number(query.get('t')) || 0)

  const report = (): Report => ({ ...stage.stats(), t: world.t, cut: world.shot.index, playing })
  const draw = (): void => {
    stage.draw(world, view)
    head.style.width = `${(world.t / LENGTH) * 100}%`
    time.textContent = `${world.t.toFixed(1)} / ${LENGTH.toFixed(0)} s`
    play.textContent = playing ? 'Pause' : 'Play'
    const k = Math.min(1, Math.max(0, (world.t - 26.2) / 1.2)) * Math.min(1, Math.max(0, (LENGTH - world.t) / 0.8))
    title.style.opacity = String(view ? 0 : k)
    dirty = false
  }
  const jump = (t: number): void => {
    seek(world, t)
    clock.reset()
    dirty = true
  }
  const run = (c: Command): void => {
    const now = world.tick * STEP
    if (c === 'toggle') playing = !playing
    else if (c === 'restart') jump(0)
    else if (c === 'back') jump(now - 2)
    else if (c === 'forward') jump(now + 2)
    else if (c === 'next') jump(CUTS[Math.min(CUTS.length - 1, cutAt(now) + 1)].from)
    else if (c === 'previous') jump(CUTS[Math.max(0, cutAt(now - 0.5))].from)
    else document.body.classList.toggle('bare')
    dirty = true
  }

  const hook: Hook = {
    stage,
    seek(t) {
      playing = false
      jump(t)
      if (!film) draw()
      return report()
    },
    draw(t) {
      pose(world, t)
      draw()
      return report()
    },
    view(eye, at, fov = 45) {
      view = fixedView(eye, at, fov)
      if (!film) draw()
    },
    shot(quality = 0.9) {
      draw()
      return canvas.toDataURL('image/jpeg', quality)
    },
    report,
    tune(name, values) {
      tune(stage, name, values)
      dirty = true
    },
  }

  document.body.classList.add('ready')
  if (film) {
    document.body.classList.add('bare')
    window.ironwake = hook
    draw()
    return
  }
  window.ironwake = hook
  let idle = 0
  const wake = (): void => {
    idle = performance.now()
    bar.classList.add('on')
  }
  addEventListener('keydown', (e) => {
    const c = command(e.code)
    if (!c) return
    e.preventDefault()
    run(c)
    wake()
  })
  addEventListener('pointermove', wake)
  play.addEventListener('click', () => {
    run('toggle')
    play.blur()
  })
  canvas.addEventListener('click', () => run('toggle'))
  const scrub = (e: PointerEvent): void => {
    const r = track.getBoundingClientRect()
    jump(((e.clientX - r.left) / r.width) * LENGTH)
  }
  track.addEventListener('pointerdown', (e) => {
    track.setPointerCapture(e.pointerId)
    scrub(e)
  })
  track.addEventListener('pointermove', (e) => {
    if (track.hasPointerCapture(e.pointerId)) scrub(e)
  })
  addEventListener('resize', () => {
    stage.resize(...fit())
    dirty = true
  })
  document.addEventListener('visibilitychange', () => clock.reset())
  let last = performance.now()
  const frame = (now: number): void => {
    const dt = (now - last) / 1000
    last = now
    if (playing) {
      const blend = clock.advance(dt, () => step(world))
      pose(world, (world.tick + blend) * STEP)
      dirty = true
    }
    if (dirty) draw()
    if (playing && now - idle > 2500) bar.classList.remove('on')
    requestAnimationFrame(frame)
  }
  wake()
  requestAnimationFrame(frame)
}

start().catch((e: unknown) => {
  console.error(e)
  status.textContent = `The scene could not start: ${e instanceof Error ? e.message : String(e)}`
})
