import type { Triple } from './sim/math.ts'
import type { Stage, Stats } from './view/stage.ts'

export interface Report extends Stats {
  t: number
  cut: number
  playing: boolean
}

export interface Hook {
  stage: Stage
  seek(t: number): Report
  draw(t: number): Report
  view(eye: Triple | null, at?: Triple, fov?: number): void
  shot(quality?: number): string
  report(): Report
  tune(name: string, values: number[]): void
}

declare global {
  interface Window {
    ironwake?: Hook
  }
}
