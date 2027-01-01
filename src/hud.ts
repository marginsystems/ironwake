import { Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import type { Game } from './sim/game.ts'
import type { V3 } from './sim/math.ts'

const CSS = `
#hud{position:fixed;inset:0;pointer-events:none;overflow:hidden;font:600 12px/1.3 system-ui,sans-serif;letter-spacing:.12em;color:#dfeef7;user-select:none}
#hud .ret{position:absolute;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px}
#hud .ret i{position:absolute;inset:8px;border:2px solid rgba(140,220,255,.9);border-radius:50%;box-shadow:0 0 8px rgba(60,180,255,.6)}
#hud .ret b{position:absolute;left:20px;top:20px;width:4px;height:4px;background:#fff;border-radius:50%}
#hud .ret.lock i{border-color:#ff6a4a;box-shadow:0 0 10px rgba(255,80,50,.8);inset:4px;transform:rotate(45deg);border-radius:4px}
#hud .ret u{position:absolute;inset:6px;opacity:0;background:linear-gradient(45deg,transparent 47%,#fff 47% 53%,transparent 53%),linear-gradient(-45deg,transparent 47%,#fff 47% 53%,transparent 53%);-webkit-mask:radial-gradient(circle,transparent 9px,#000 10px);mask:radial-gradient(circle,transparent 9px,#000 10px)}
#hud .foe{--c:rgba(255,100,70,.7);position:absolute;left:0;top:0;width:var(--s);height:var(--s);margin:calc(var(--s)/-2) 0 0 calc(var(--s)/-2);background:linear-gradient(var(--c),var(--c)) 0 0/25% 2px,linear-gradient(var(--c),var(--c)) 0 0/2px 25%,linear-gradient(var(--c),var(--c)) 100% 0/25% 2px,linear-gradient(var(--c),var(--c)) 100% 0/2px 25%,linear-gradient(var(--c),var(--c)) 0 100%/25% 2px,linear-gradient(var(--c),var(--c)) 0 100%/2px 25%,linear-gradient(var(--c),var(--c)) 100% 100%/25% 2px,linear-gradient(var(--c),var(--c)) 100% 100%/2px 25%;background-repeat:no-repeat}
#hud .hp{position:absolute;left:0;top:0;width:40px;height:3px;margin-left:-20px;background:rgba(0,0,0,.5)}
#hud .hp i{display:block;height:100%;background:#ff5a3c}
#hud .hint{position:absolute;left:16px;bottom:14px;font-size:11px;font-weight:500;letter-spacing:.04em;color:rgba(235,235,230,.8);text-shadow:0 1px 3px #000,0 0 6px #000;display:flex;flex-wrap:wrap;gap:4px 14px;max-width:calc(100% - 32px)}
#hud .hint kbd{font:inherit;font-weight:700;color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:3px;padding:0 4px;margin-right:4px;background:rgba(0,0,0,.35)}
#hud.off .hint{display:none}
#hud .stat{position:absolute;left:18px;top:16px;text-shadow:0 1px 4px #000}
#hud .hull{width:160px;height:4px;margin-top:6px;background:rgba(255,255,255,.15)}
#hud .hull i{display:block;height:100%;background:#5cc8ff}
#hud .say{position:absolute;left:0;right:0;top:9%;text-align:center;font-size:clamp(18px,2.6vw,34px);font-weight:800;letter-spacing:.4em;text-indent:.4em;text-shadow:0 0 24px rgba(255,110,40,.7),0 2px 10px #000;opacity:0}
#hud .hurt{position:absolute;inset:0;box-shadow:inset 0 0 120px rgba(255,40,20,.55);opacity:0}
body.playing #game{cursor:none}
body.playing #bar,body.playing #title{display:none}
`

const GROUND: [string, string][] = [
  ['WASD', 'walk, turn'],
  ['Right drag', 'orbit'],
  ['Click / F', 'fire'],
  ['Space', 'stomp'],
  ['T', 'transform'],
  ['P', 'pause'],
  ['H', 'hide'],
]
const AIR: [string, string][] = [
  ['A D', 'bank'],
  ['W S', 'throttle'],
  ['Space', 'boost up'],
  ['F', 'fire'],
  ['T', 'land'],
  ['P', 'pause'],
  ['H', 'hide'],
]

interface Hud {
  toggle(): void
  take(g: Game): void
  draw(g: Game, camera: PerspectiveCamera): void
}

function el(tag: string, cls: string, parent: HTMLElement, html = ''): HTMLElement {
  const e = document.createElement(tag)
  e.className = cls
  e.innerHTML = html
  parent.appendChild(e)
  return e
}

export function createHud(): Hud {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)
  document.body.classList.add('playing')
  const root = el('div', '', document.body)
  root.id = 'hud'
  const hurt = el('div', 'hurt', root)
  const marks = el('div', '', root)
  const ret = el('div', 'ret', root, '<i></i><b></b><u></u>')
  const cross = ret.querySelector('u') as HTMLElement
  const stat = el('div', 'stat', root, '<span></span><div class="hull"><i></i></div>')
  const label = stat.querySelector('span') as HTMLElement
  const hull = stat.querySelector('i') as HTMLElement
  const say = el('div', 'say', root)
  const hint = el('div', 'hint', root)
  const pool: { box: HTMLElement; hp: HTMLElement; fill: HTMLElement }[] = []
  const v = new Vector3()
  let said = -10
  let pain = 0
  let mode = ''
  let text = ''
  const speak = (s: string, t: number): void => {
    say.textContent = s
    said = t
  }
  const screen = (p: V3, cam: PerspectiveCamera): [number, number] | null => {
    v.set(p.x, p.y, p.z).project(cam)
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null
    return [(v.x * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight]
  }
  return {
    toggle() {
      root.classList.toggle('off')
    },
    take(g) {
      for (const e of g.events) {
        if (e.kind === 'wave') speak(g.flight.mode === 'fly' ? 'INTERCEPT' : `WAVE ${e.power}`, g.t)
        if (e.kind === 'clear') speak('AREA CLEAR', g.t)
        if (e.kind === 'lift') speak('TRANSFORM', g.t)
        if (e.kind === 'struck') pain = Math.min(1, pain + 0.5)
      }
      pain *= 0.95
    },
    draw(g, cam) {
      const air = g.flight.mode !== 'walk'
      const m = air ? 'air' : 'ground'
      if (m !== mode) {
        mode = m
        hint.innerHTML = (air ? AIR : GROUND).map(([k, a]) => `<span><kbd>${k}</kbd>${a}</span>`).join('')
      }
      const b = g.battle
      const s = air
        ? `ALT ${Math.round(g.flight.at.y)} M · ${Math.round(g.flight.speed * 3.6)} KM/H · ${b.kills} DOWN`
        : `WAVE ${Math.max(1, b.wave)} · ${b.kills} DOWN`
      if (s !== text) label.textContent = text = s
      hull.style.width = `${b.hull}%`
      const age = g.t - said
      say.style.opacity = String(Math.max(0, Math.min(1, age * 4, (2.2 - age) * 2)))
      hurt.style.opacity = String(pain)

      const locked = b.foes.find((f) => f.id === b.lock)
      const free = g.flight.mode === 'walk' && g.aimed
      const at = (locked && !free && screen(locked.p, cam)) || [
        (g.reticle[0] * 0.5 + 0.5) * innerWidth,
        (0.5 - g.reticle[1] * 0.5) * innerHeight,
      ]
      ret.style.transform = `translate(${at[0]}px,${at[1]}px)`
      ret.style.display = g.flight.mode === 'walk' || g.flight.mode === 'fly' ? '' : 'none'
      ret.classList.toggle('lock', !!locked)
      cross.style.opacity = String(Math.max(0, 1 - b.mark * 6))

      let n = 0
      for (const f of b.foes) {
        if (f.leaving || f.air !== (g.flight.mode === 'fly')) continue
        const p = screen(f.p, cam)
        if (!p) continue
        if (!pool[n]) {
          const box = el('div', 'foe', marks)
          const hp = el('div', 'hp', marks, '<i></i>')
          pool.push({ box, hp, fill: hp.firstElementChild as HTMLElement })
        }
        const q = pool[n++]
        const d = cam.position.distanceTo(v.set(f.p.x, f.p.y, f.p.z))
        const size = Math.max(18, (((f.r * 2.2) / d) * (innerHeight / 2)) / Math.tan((cam.fov * Math.PI) / 360))
        q.box.style.display = ''
        q.hp.style.display = f === locked || f.hp < f.max ? '' : 'none'
        q.box.style.setProperty('--c', f === locked ? '#ffc0a8' : 'rgba(255,100,70,.6)')
        q.box.style.setProperty('--s', `${size}px`)
        q.box.style.transform = `translate(${p[0]}px,${p[1]}px)`
        q.hp.style.transform = `translate(${p[0]}px,${p[1] - size / 2 - 8}px)`
        q.fill.style.width = `${Math.max(0, (f.hp / f.max) * 100)}%`
      }
      for (let i = n; i < pool.length; i++) pool[i].box.style.display = pool[i].hp.style.display = 'none'
    },
  }
}
