import { Vector3, Vector4 } from 'three'
import { distance, vec } from './sim/math.ts'
import type { Triple } from './sim/math.ts'
import type { Shot } from './sim/types.ts'
import type { Stage } from './view/stage.ts'

export const fixedView = (eye: Triple | null, at?: Triple, fov = 45, exposure = 1): Shot | undefined =>
  eye && at
    ? {
        eye: vec(eye),
        target: vec(at),
        fov,
        roll: 0,
        focus: distance(vec(eye), vec(at)),
        aperture: 0,
        exposure,
        index: -1,
      }
    : undefined

export function tune(stage: Stage, name: string, values: number[]): void {
  if (name === 'exposure') stage.exposure = values[0]
  else if (name === 'fog') stage.optics.fogGain.value = values[0]
  else if (name === 'look') stage.optics.look.value.fromArray(values)
  else if (name === 'moon') stage.sky.moon.intensity = values[0]
  else if (name === 'shadows') stage.sky.moon.shadow.intensity = values[0]
  else {
    const v: unknown = stage.light.uniforms[name]?.value
    if (v instanceof Vector4 || v instanceof Vector3) v.fromArray(values)
    else if (typeof v === 'number') stage.light.uniforms[name].value = values[0]
  }
}
