import type { Controls, GameplayState } from './sim/game.ts'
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
  advance?(seconds: number, c?: Partial<Controls>): GameplayState
  resume?(): void
}

interface Arcade {
  score?(value: number, how?: { unit: string }): boolean
  ready?(): void
}

declare global {
  interface Window {
    OWA?: Arcade
    ironwake?: Hook
    readonly gameplayState?: () => GameplayState
  }
}
