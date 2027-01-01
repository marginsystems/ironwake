import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import type { Hook, Report } from '../src/hook.ts'
import { CUTS } from '../src/sim/camera.ts'
import { LENGTH } from '../src/sim/motion.ts'
import { open } from './browser.ts'

const out = process.argv[2] ?? 'shots/play'
mkdirSync(out, { recursive: true })
const { page, errors, close } = await open('?', 1280, 720)
const report = (): Promise<Report> => page.evaluate(() => (window.ironwake as Hook).report())
const until = (test: string): Promise<unknown> =>
  page.waitForFunction(`(() => { const r = window.ironwake.report(); return ${test} })()`, null, { timeout: 60000 })
const picture = (name: string): Promise<Buffer> => page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg' })

try {
  await until('r.playing && r.t > 1.5')
  const first = await report()
  assert.ok(first.baked, 'baked light is missing')
  assert.deepEqual(first.size, [1280, 720])
  console.log(`plays on load, ${first.samples}x MSAA, ${first.renderer}`)

  await page.mouse.move(640, 400)
  await page.click('#play')
  const held = await report()
  assert.equal(held.playing, false)
  assert.equal(await page.innerText('#play'), 'Play')
  await page.waitForTimeout(300)
  assert.equal((await report()).t, held.t)
  console.log('the button pauses')

  const box = await page.locator('#track').boundingBox()
  assert.ok(box)
  await page.mouse.click(box.x + box.width * 0.65, box.y + box.height / 2)
  await until(`Math.abs(r.t - ${LENGTH * 0.65}) < 0.5`)
  await page.waitForTimeout(200)
  assert.ok((await page.innerText('#time')).startsWith('19.'))
  await picture('scrubbed')
  console.log('the timeline scrubs')

  await page.keyboard.press('ArrowRight')
  assert.ok(Math.abs((await report()).t - (LENGTH * 0.65 + 2)) < 0.5)
  await page.keyboard.press('ArrowLeft')
  assert.ok(Math.abs((await report()).t - LENGTH * 0.65) < 0.5)
  await page.keyboard.press('ArrowDown')
  assert.ok(Math.abs((await report()).t - CUTS[8].from) < 0.05)
  await page.keyboard.press('ArrowUp')
  assert.ok(Math.abs((await report()).t - CUTS[7].from) < 0.05)
  await page.keyboard.press('KeyH')
  assert.equal(await page.isVisible('#bar'), false)
  await page.keyboard.press('KeyH')
  console.log('keys step through time and cuts and hide the bar')

  await page.mouse.click(box.x + box.width * 0.93, box.y + box.height / 2)
  await page.waitForTimeout(200)
  assert.ok(Number(await page.$eval('#title', (e) => (e as HTMLElement).style.opacity)) > 0.9)
  await picture('title')
  await page.mouse.click(box.x + box.width * 0.98, box.y + box.height / 2)
  await page.keyboard.press('Space')
  await until('r.playing && r.t < 5')
  console.log('the title shows at the end and playback loops')

  await page.keyboard.press('KeyR')
  assert.ok((await report()).t < 1)

  await page.setViewportSize({ width: 420, height: 860 })
  await until('r.size[0] === 420 && r.size[1] === 860')
  await page.evaluate(() => (window.ironwake as Hook).seek(19.5))
  await picture('narrow')
  console.log('resize works')

  await page.goto(new URL('?t=11', page.url()).href)
  await page.waitForFunction(() => !!window.ironwake, null, { timeout: 120000 })
  const still = await report()
  assert.ok(!still.playing && still.t === 11)
  console.log(`?t= opens paused, ${errors.length} errors`)
  assert.equal(errors.length, 0)
} finally {
  await close()
}
