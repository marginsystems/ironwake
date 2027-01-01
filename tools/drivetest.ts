import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import type { Frame } from 'playwright-core'
import type { Hook } from '../src/hook.ts'
import type { GameplayState } from '../src/sim/game.ts'
import { open, visit } from './browser.ts'

const [out = 'shots/drive', size = '960x540', where = '?play=1'] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const live = /^https?:\/\//.test(where)
mkdirSync(out, { recursive: true })
const t0 = Date.now()
const { page, errors, close } = live ? await visit(where, w, h) : await open(where === '/' ? '' : where, w, h)

async function find(playing = true): Promise<Frame> {
  if (live) await page.waitForSelector('iframe', { timeout: 60000 })
  for (let i = 0; i < 600; i++) {
    const f = live ? page.frames().find((q) => q !== page.mainFrame() && q.url().startsWith('http')) : page.mainFrame()
    const ready = await f
      ?.evaluate((p) => !!window.ironwake && !!window.gameplayState === p, playing)
      .catch(() => false)
    if (f && ready) return f
    await page.waitForTimeout(500)
  }
  await page.screenshot({ path: `${out}/fail.jpg`, type: 'jpeg' }).catch(() => null)
  throw Error(`The ${playing ? 'game' : 'film'} did not start`)
}

const soft = process.env.MERGESTORM_BOX === '1' && process.platform !== 'win32'
const picture = (name: string): Promise<Buffer> =>
  page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', timeout: 120000 })
const turned = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a))

try {
  const game = await find()
  await game.evaluate(() => {
    Object.defineProperty(window, 'OWA', {
      configurable: true,
      value: { score: (n: number) => (document.body.dataset.score = String(n)) !== '' },
    })
  })
  if (live) await page.focus('iframe')
  console.log(`started in ${((Date.now() - t0) / 1000).toFixed(1)} s at ${new URL(game.url()).pathname}`)
  const info = await game.evaluate(() => (window.ironwake as Hook).report())
  console.log(`${info.renderer}, ${info.samples}x MSAA, baked light ${info.baked}`)
  assert.ok(info.baked)
  const state = (): Promise<GameplayState> => game.evaluate(() => (window.gameplayState as () => GameplayState)())
  const until = (test: string, timeout = 300000): Promise<unknown> =>
    game.waitForFunction(`(() => { const s = window.gameplayState(); return ${test} })()`, null, {
      timeout,
      polling: 100,
    })
  const pass = async (s: number): Promise<GameplayState> => {
    const t = (await state()).t
    await until(`s.t > ${t + s}`)
    return state()
  }
  const hold = async (key: string, s: number): Promise<GameplayState> => {
    await page.keyboard.down(key)
    const r = await pass(s)
    await page.keyboard.up(key)
    return r
  }
  const pace = async (name: string): Promise<void> => {
    if (soft) return
    const r = await game.evaluate(
      () =>
        new Promise<string>((done) => {
          const gaps: number[] = []
          let last = performance.now()
          const tick = (now: number): void => {
            gaps.push(now - last)
            last = now
            if (gaps.length < 120) requestAnimationFrame(tick)
            else {
              gaps.sort((a, b) => a - b)
              const s = (window.ironwake as Hook).report()
              done(`median ${gaps[60].toFixed(1)} ms, 95% ${gaps[114].toFixed(1)} ms, ${s.calls} calls`)
            }
          }
          requestAnimationFrame(tick)
        }),
    )
    console.log(`${name}: ${r}`)
  }

  const s0 = await pass(1)
  assert.ok(!s0.airborne && s0.enemies > 0)
  assert.ok(await game.isVisible('#hud .hint'))
  assert.ok(!(await game.isVisible('#bar')))
  await picture('1-start')
  await pace('ground')

  const s1 = await hold('KeyW', 3)
  assert.ok(s1.z > s0.z + 6, `W moved ${s1.z - s0.z}`)
  console.log(`W: forward ${(s1.z - s0.z).toFixed(1)} m`)
  const s2 = await pass(2.5)
  assert.ok(s2.speed === 0, `still moving at ${s2.speed}`)
  const s3 = await hold('KeyS', 2.5)
  assert.ok(s3.z < s2.z - 2, `S moved ${s2.z - s3.z}`)
  console.log(`S: back ${(s2.z - s3.z).toFixed(1)} m`)
  const s4 = await hold('KeyA', 1.5)
  assert.ok(turned(s3.yaw, s4.yaw) > 0.25, `A turned ${turned(s3.yaw, s4.yaw)}`)
  const s5 = await hold('KeyD', 1.5)
  assert.ok(turned(s4.yaw, s5.yaw) < -0.25, `D turned ${turned(s4.yaw, s5.yaw)}`)
  console.log(`A/D: turned ${turned(s3.yaw, s4.yaw).toFixed(2)} and ${turned(s4.yaw, s5.yaw).toFixed(2)} rad`)
  const s6 = await pass(1.5)

  for (const way of [1, -1]) {
    await page.mouse.move(w / 2, h / 2)
    await page.mouse.down({ button: 'right' })
    for (let i = 1; i <= 10; i++) await page.mouse.move(w / 2 + way * i * 20, h / 2)
    await page.mouse.up({ button: 'right' })
    const s7 = await pass(0.8)
    if (way < 0) break
    const by = turned(s6.cameraYaw, s7.cameraYaw)
    assert.ok(Math.abs(by) > 0.3, `drag turned ${by}`)
    console.log(`right drag: camera turned ${by.toFixed(2)} rad`)
    await picture('2-orbit')
  }

  const box = await game.locator('#hud .foe:visible').first().boundingBox()
  assert.ok(box, 'an enemy is marked on screen')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  for (let i = 0; i < 6; i++) {
    const b = await game
      .locator('#hud .foe:visible')
      .first()
      .boundingBox({ timeout: 2000 })
      .catch(() => null)
    if (b) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await pass(0.4)
  }
  await picture('3-fire')
  await page.mouse.up()
  const s8 = await pass(0.5)
  assert.ok(s8.shots > 5 && s8.hits > 0, JSON.stringify(s8))
  console.log(`left mouse: ${s8.shots} shots, ${s8.hits} hits`)
  const s9 = await hold('KeyF', 1)
  assert.ok(s9.shots > s8.shots + 2)
  console.log('F fires')

  await page.keyboard.press('Space')
  await pass(1.4)
  await picture('4-stomp')
  await page.keyboard.press('KeyH')
  await game.waitForSelector('#hud.off', { state: 'attached', timeout: 60000 })
  assert.ok(!(await game.isVisible('#hud .hint')))
  await page.keyboard.press('KeyH')
  console.log('H hides the hint')

  await page.keyboard.press('KeyP')
  await game.waitForSelector('#sheet', { timeout: 60000 })
  const held = (await state()).t
  await page.waitForTimeout(600)
  assert.equal((await state()).t, held)
  await picture('4-menu')
  await game.click('#sheet button:has-text("Credits")')
  await game.waitForSelector('#sheet h3', { timeout: 30000 })
  await picture('4-credits')
  const back = await game.locator('#sheet button:has-text("Resume")').boundingBox()
  assert.ok(back && back.y + back.height <= h, 'Resume stays on screen under the credits')
  await game.click('#sheet button:has-text("Resume")')
  await pass(0.2)
  console.log('P pauses, credits open, resume continues')

  await page.keyboard.press('KeyT')
  await until('s.airborne')
  await pass(1.5)
  await picture('5-rise')
  await until(`s.mode === 'fly'`)
  const f0 = await state()
  const f1 = await hold('Space', 1.5)
  assert.ok(f1.y > f0.y + 10, `climbed ${f1.y - f0.y}`)
  const f2 = await hold('KeyA', 1.2)
  assert.ok(turned(f1.yaw, f2.yaw) > 0.3, `banked ${turned(f1.yaw, f2.yaw)}`)
  const f3 = await hold('KeyF', 1)
  assert.ok(f3.shots > f2.shots + 2)
  await picture('6-fly')
  await pace('flight')
  console.log(`flight: climbed ${(f1.y - f0.y).toFixed(0)} m, turned ${turned(f1.yaw, f2.yaw).toFixed(2)} rad, fired`)
  await page.keyboard.press('KeyT')
  await until(`s.mode === 'walk'`)
  await pass(0.3)
  await picture('7-land')
  const g0 = await pass(1)
  const g1 = await hold('KeyW', 3)
  assert.ok(!g1.airborne && Math.hypot(g1.x - g0.x, g1.z - g0.z) > 5)
  console.log('landed and walking again')
  const score = await game.evaluate(() => document.body.dataset.score)
  console.log(score ? `score reported: ${score}` : 'no wave cleared, no score reported')

  if (where !== '?play=1') {
    await game.click('#switch')
    const film = await find(false)
    await film.waitForFunction(() => (window.ironwake?.report().t ?? 0) > 0.2, null, {
      timeout: 300000,
      polling: 250,
    })
    assert.equal(await film.textContent('#switch'), 'Play')
    await film.evaluate(() => (window.ironwake as Hook).seek(12))
    await picture('8-film')
    console.log('the film opens from the menu and plays')
    await film.click('#switch')
    await find()
    console.log('the game opens again from the film')
  }
  console.log(errors.length, 'errors')
  assert.equal(errors.length, 0)
} finally {
  await close()
}
