import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

const ARCADE_TITLE = 'Mech Uprising — Grok 5 Edition'

const arcade = (): Plugin => ({
  name: 'arcade',
  transformIndexHtml: (html) =>
    html
      .replace('<title>Ironwake</title>', `<title>${ARCADE_TITLE}</title>`)
      .replace('<h1>IRONWAKE</h1>', '<h1>MECH UPRISING</h1>'),
  generateBundle() {
    const read = (f: string): string => readFileSync(f, 'utf8')
    this.emitFile({ type: 'asset', fileName: 'LICENSE', source: read('LICENSE') })
    this.emitFile({ type: 'asset', fileName: 'CREDITS.txt', source: read('ASSETS.md') })
    this.emitFile({
      type: 'asset',
      fileName: 'THIRD-PARTY-NOTICES.txt',
      source: `three.js\n\n${read('node_modules/three/LICENSE')}\nmeshoptimizer\n\n${read('licenses/meshoptimizer.txt')}`,
    })
  },
})

export default defineConfig(({ mode }) => ({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  plugins: mode === 'arcade' ? [arcade()] : [],
}))
