import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { LENGTH } from '../src/sim/motion.ts'
import { call, grab, open, snap } from './browser.ts'

const [out = 'shots/ironwake.mp4', size = '1280x720', fps = '30', from = '0', to = String(LENGTH)] =
  process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const frames = Math.round((Number(to) - Number(from)) * Number(fps))
const at = (i: number): string => `k.seek(${Number(from) + i / Number(fps)})`
const { page, errors, close } = await open('?film', w, h)
if (!out.endsWith('.mp4')) {
  mkdirSync(out, { recursive: true })
  try {
    for (let i = 0; i < frames; i++) {
      await call(page, at(i))
      await snap(page, `${out}/${String(i).padStart(4, '0')}.jpg`, 0.85)
    }
  } finally {
    await close()
  }
} else {
  mkdirSync(dirname(out), { recursive: true })
  const codec = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', fps, '-i', '-', ...codec, out], {
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  const closed = once(ff, 'close')
  try {
    for (let i = 0; i < frames; i++) {
      await call(page, at(i))
      if (!ff.stdin.write(await grab(page, 0.95))) await once(ff.stdin, 'drain')
      if (i % (Number(fps) * 5) === 0) console.log(`${i} / ${frames}`)
    }
  } finally {
    ff.stdin.end()
    await close()
  }
  const [code] = (await closed) as [number]
  if (code !== 0) throw Error('ffmpeg could not write the film')
}
console.log('wrote', out)
if (errors.length) process.exitCode = 1
