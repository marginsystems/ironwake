import { createPad, listen } from './controls.ts'
import { scoreOf } from './entry.ts'
import type { Hook } from './hook.ts'
import { createHud } from './hud.ts'
import { fixedView, tune } from './lens.ts'
import { createClock } from './loop.ts'
import { gameMenu } from './menu.ts'
import { idle, stateOf } from './sim/game.ts'
import type { Controls, GameplayState } from './sim/game.ts'
import type { Shot } from './sim/types.ts'
import { loadPlay } from './view/play/scene.ts'

export async function startPlay(
  canvas: HTMLCanvasElement,
  progress: (k: number) => void,
  query: URLSearchParams,
  arcade: boolean,
): Promise<void> {
  const scene = await loadPlay(canvas, import.meta.env.BASE_URL, progress)
  const { game, stage } = scene
  const film = query.has('film')
  const ratio = (): number => (film ? 1 : Math.min(devicePixelRatio, 2, Math.max(1, 2560 / innerWidth)))
  const fit = (): void => stage.resize(Math.round(innerWidth * ratio()), Math.round(innerHeight * ratio()))
  fit()
  canvas.setAttribute('aria-label', 'Pilot a giant mech through a burning city')
  const hud = createHud()
  const pad = createPad()
  let view: Shot | undefined
  let manual = film
  let paused = false
  let cleared = 0
  const step = (c: Controls): void => {
    scene.step(c)
    hud.take(game)
    if (!manual && game.events.some((e) => e.kind === 'clear'))
      window.OWA?.score?.(scoreOf(game.battle.kills, ++cleared), { unit: 'pts' })
  }
  const draw = (alpha: number): void => {
    scene.draw(alpha, view)
    hud.draw(game, stage.camera)
  }
  const report = (): ReturnType<Hook['report']> => ({
    ...stage.stats(),
    t: game.t,
    cut: 0,
    playing: !manual && !paused,
  })
  const advance = (seconds: number, c: Partial<Controls> = {}): GameplayState => {
    manual = true
    const n = Math.round(seconds * 60)
    for (let i = 0; i < n; i++)
      step({
        ...idle(),
        aspect: innerWidth / innerHeight,
        ...c,
        stomp: !!c.stomp && i === 0,
        morph: !!c.morph && i === 0,
      })
    return stateOf(game)
  }
  Object.defineProperty(window, 'gameplayState', {
    value: Object.freeze(() => stateOf(game)),
    writable: false,
    configurable: false,
  })
  window.ironwake = {
    stage,
    seek(t) {
      advance(Math.max(0, t - game.t))
      draw(1)
      return report()
    },
    draw(t) {
      advance(Math.max(0, t - game.t))
      draw(1)
      return report()
    },
    view(eye, at, fov = 45) {
      view = fixedView(eye, at, fov, 1.1)
      if (!film) draw(1)
    },
    shot(quality = 0.9) {
      draw(1)
      return canvas.toDataURL('image/jpeg', quality)
    },
    report,
    tune: (name, values) => tune(stage, name, values),
    advance,
    resume() {
      manual = false
    },
  }
  document.body.classList.add('ready')
  draw(1)
  if (film) return
  listen(pad, canvas, () => paused)
  const clock = createClock(0.5)
  gameMenu(arcade, (on) => {
    paused = on
    pad.clear()
    clock.reset()
  })
  window.OWA?.ready?.()
  addEventListener('resize', () => {
    fit()
    if (paused) draw(1)
  })
  let last = performance.now()
  document.addEventListener('visibilitychange', () => {
    clock.reset()
    last = performance.now()
  })
  const frame = (now: number): void => {
    const dt = (now - last) / 1000
    last = now
    if (pad.took('KeyH')) hud.toggle()
    if (!manual && !paused) {
      const alpha = clock.advance(dt, () => step(pad.read(innerWidth / innerHeight)))
      draw(alpha)
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
