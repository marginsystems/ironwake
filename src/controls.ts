import { idle } from './sim/game.ts'
import type { Controls } from './sim/game.ts'

const USED = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'KeyF',
  'KeyT',
  'KeyH',
])

interface Pad {
  read(aspect: number): Controls
  took(code: string): boolean
  key(code: string, down: boolean, repeat?: boolean): boolean
  button(b: number, down: boolean): void
  move(x: number, y: number, dx: number, dy: number): void
  clear(): void
}

export function createPad(): Pad {
  const held = new Set<string>()
  const pressed = new Set<string>()
  let fire = false
  let tapped = false
  let orbit = false
  let drag: [number, number] = [0, 0]
  let aim: [number, number] | null = null
  const on = (...codes: string[]): number => (codes.some((c) => held.has(c)) ? 1 : 0)
  const took = (code: string): boolean => pressed.delete(code)
  return {
    took,
    key(code, down, repeat = false) {
      if (!USED.has(code)) return false
      if (down) {
        if (!repeat && !held.has(code)) pressed.add(code)
        held.add(code)
      } else held.delete(code)
      return true
    },
    button(b, down) {
      if (b === 0) {
        fire = down
        if (down) tapped = true
      } else if (b === 2) orbit = down
    },
    move(x, y, dx, dy) {
      if (orbit) {
        drag = [drag[0] + dx, drag[1] + dy]
        return
      }
      aim = [x, y]
    },
    clear() {
      held.clear()
      pressed.clear()
      fire = tapped = orbit = false
      drag = [0, 0]
    },
    read(aspect) {
      const c: Controls = {
        ...idle(),
        move: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
        turn: on('KeyA', 'ArrowLeft') - on('KeyD', 'ArrowRight'),
        fire: fire || tapped || held.has('KeyF') || pressed.has('KeyF'),
        boost: held.has('Space'),
        stomp: took('Space'),
        morph: took('KeyT'),
        drag,
        aim,
        aspect,
      }
      pressed.delete('KeyF')
      tapped = false
      drag = [0, 0]
      return c
    },
  }
}

const codeOf = (e: KeyboardEvent): string =>
  e.code || (e.key === ' ' ? 'Space' : e.key.length === 1 ? `Key${e.key.toUpperCase()}` : e.key)

export function listen(pad: Pad, canvas: HTMLCanvasElement, off: () => boolean = () => false): void {
  addEventListener('keydown', (e) => {
    if (off() || e.metaKey || e.ctrlKey || e.altKey) return
    if (pad.key(codeOf(e), true, e.repeat)) e.preventDefault()
  })
  addEventListener('keyup', (e) => {
    if (off()) return
    if (pad.key(codeOf(e), false)) e.preventDefault()
  })
  let last: [number, number] | null = null
  addEventListener('blur', () => pad.clear())
  document.addEventListener('visibilitychange', () => pad.clear())
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    last = [e.clientX, e.clientY]
    pad.move((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, 0, 0)
    pad.button(e.button, true)
  })
  const up = (e: PointerEvent): void => {
    if (!(e.buttons & 1)) pad.button(0, false)
    if (!(e.buttons & 2)) pad.button(2, false)
  }
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', () => pad.clear())
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons & 1) pad.button(0, true)
    if (e.buttons & 2) pad.button(2, true)
    up(e)
    const [px, py] = last ?? [e.clientX, e.clientY]
    last = [e.clientX, e.clientY]
    pad.move((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, e.clientX - px, e.clientY - py)
  })
}
