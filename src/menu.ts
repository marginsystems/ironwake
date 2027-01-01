import { otherSide } from './entry.ts'

const CSS = `
#menu{position:fixed;right:14px;top:12px;display:flex;gap:6px;z-index:5;font:600 11px/1 system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase}
#menu a,#menu button,#sheet button{font:inherit;letter-spacing:inherit;text-transform:inherit;color:#dfeef7;background:rgba(8,10,14,.55);border:1px solid rgba(160,210,240,.35);padding:7px 10px;cursor:pointer;text-decoration:none}
#menu a:hover,#menu button:hover,#sheet button:hover,#menu a:focus-visible,#menu button:focus-visible,#sheet button:focus-visible{border-color:#5cc8ff;color:#fff;outline:none}
#sheet{position:fixed;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;background:rgba(4,5,8,.72);font:500 13px/1.5 system-ui,sans-serif;color:#dfeef7}
#sheet[hidden]{display:none}
#sheet section{width:min(640px,calc(100% - 48px));max-height:calc(100% - 48px);display:flex;flex-direction:column;gap:14px;padding:22px;box-sizing:border-box;background:#0b0d11;border:1px solid rgba(160,210,240,.3)}
#sheet h2{margin:0;font-size:20px;font-weight:800;letter-spacing:.3em;text-transform:uppercase}
#sheet h3{margin:16px 0 4px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#5cc8ff}
#sheet p{margin:4px 0;color:#b9c4cc}
#sheet .body{flex:0 1 auto;overflow:auto;min-height:0;overflow-wrap:anywhere}
#sheet h2,#sheet .row{flex:none}
#sheet .row{display:flex;flex-wrap:wrap;gap:8px;font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase}
#sheet dl{display:grid;grid-template-columns:auto 1fr 1fr;gap:6px 18px;margin:0}
#sheet dt{color:#fff;font-weight:700}
#sheet dd{margin:0;color:#b9c4cc}
body.arcade #hud .stat{top:58px}
body.bare #menu{display:none}
body.arcade #veil h1{letter-spacing:.3em;text-indent:.3em;text-align:center}
`

const KEYS: [string, string, string][] = [
  ['', 'On foot', 'In flight'],
  ['W S', 'Walk forward and back', 'Faster, slower and lower'],
  ['A D', 'Turn', 'Bank and turn'],
  ['Right drag', 'Orbit the camera', 'Orbit the camera'],
  ['Left mouse / F', 'Fire at the reticle', 'Fire ahead'],
  ['Space', 'Heavy stomp', 'Boost upward'],
  ['T', 'Transform and take off', 'Unfold and land'],
  ['P / Esc', 'Pause', 'Pause'],
  ['H', 'Hide the hint', 'Hide the hint'],
]

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  parent: HTMLElement,
  text = '',
  cls = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.textContent = text
  if (cls) e.className = cls
  parent.appendChild(e)
  return e
}

const plain = (s: string): string => s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').replace(/`|\*\*/g, '')

function creditLines(md: string): { head: boolean; text: string }[] {
  const out: { head: boolean; text: string }[] = []
  for (const raw of md.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('# ') || /^\|\s*-/.test(line)) continue
    if (line.startsWith('## ')) out.push({ head: true, text: line.slice(3) })
    else if (line.startsWith('|')) {
      const cells = line
        .split('|')
        .map((c) => plain(c.trim()))
        .filter(Boolean)
      if (cells[0] !== 'File') out.push({ head: false, text: cells.slice(1).join(' · ') })
    } else out.push({ head: false, text: plain(line.replace(/^- /, '')) })
  }
  return out
}

function bar(arcade: boolean, game: boolean): HTMLElement {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)
  if (arcade) document.body.classList.add('arcade')
  const nav = make('nav', document.body)
  nav.id = 'menu'
  const link = make('a', nav, game ? 'Watch film' : 'Play')
  link.href = otherSide(arcade, game)
  link.id = 'switch'
  return nav
}

export function filmMenu(arcade: boolean): void {
  bar(arcade, false)
}

export function gameMenu(arcade: boolean, changed: (paused: boolean) => void): void {
  const nav = bar(arcade, true)
  const sheet = make('div', document.body)
  sheet.id = 'sheet'
  sheet.hidden = true
  sheet.setAttribute('role', 'dialog')
  sheet.setAttribute('aria-modal', 'true')
  const box = make('section', sheet)
  const title = make('h2', box)
  const body = make('div', box, '', 'body')
  const row = make('div', box, '', 'row')
  let credits: Promise<string> | null = null

  const button = (parent: HTMLElement, text: string, act: () => void): HTMLButtonElement => {
    const b = make('button', parent, text)
    b.type = 'button'
    b.addEventListener('click', () => {
      b.blur()
      act()
    })
    return b
  }
  const set = (on: boolean): void => {
    if (on === !sheet.hidden) return
    sheet.hidden = !on
    if (on) row.querySelector('button')?.focus()
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    changed(on)
  }
  const pause = (): void => {
    title.textContent = 'Paused'
    body.replaceChildren()
    const dl = make('dl', body)
    for (const [k, a, b] of KEYS) {
      make('dt', dl, k)
      make('dd', dl, a)
      make('dd', dl, b)
    }
    set(true)
  }
  const about = (): void => {
    title.textContent = 'Credits'
    body.replaceChildren()
    const wait = make('p', body, 'Loading credits')
    set(true)
    credits ??= import('../ASSETS.md?raw').then((m) => m.default)
    credits.then(
      (md) => {
        if (!wait.isConnected) return
        body.replaceChildren()
        for (const l of creditLines(md)) make(l.head ? 'h3' : 'p', body, l.text)
      },
      () => {
        credits = null
        wait.textContent = 'The credits could not be loaded.'
      },
    )
  }
  button(row, 'Resume', () => set(false))
  button(row, 'Restart', () => location.reload())
  button(row, 'Watch film', () => location.assign(otherSide(arcade, true)))
  button(row, 'Credits', about)
  const first = nav.firstChild
  nav.insertBefore(button(nav, 'Pause', pause), first)
  button(nav, 'Credits', about)
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.code !== 'KeyP' && e.code !== 'Escape')) return
    e.preventDefault()
    if (sheet.hidden) pause()
    else set(false)
  })
}
