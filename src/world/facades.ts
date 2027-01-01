export interface Facades {
  position: number[]
  normal: number[]
  face: number[]
  look: number[]
  index: number[]
}

export interface Clad {
  seed: number
  burn: number
  style: number
  tone: number
}

export const createFacades = (): Facades => ({ position: [], normal: [], face: [], look: [], index: [] })

type P = [number, number, number]

function corner(f: Facades, p: P, n: P, face: [number, number, number, number], c: Clad): void {
  f.position.push(...p)
  f.normal.push(...n)
  f.face.push(...face)
  f.look.push(c.seed, c.burn, c.style, c.tone)
}

function panel(f: Facades, c: Clad, n: P, pts: P[], uv: [number, number][], w: number, top: number): void {
  const base = f.position.length / 3
  pts.forEach((p, i) => corner(f, p, n, [uv[i][0], uv[i][1], w, top], c))
  f.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

export function tower(f: Facades, c: Clad, x: number, z: number, w: number, d: number, y0: number, y1: number): void {
  const a = x - w / 2
  const b = x + w / 2
  const e = z - d / 2
  const g = z + d / 2
  const sides: [P, [number, number], [number, number], number][] = [
    [[0, 0, 1], [a, g], [b, g], w],
    [[1, 0, 0], [b, g], [b, e], d],
    [[0, 0, -1], [b, e], [a, e], w],
    [[-1, 0, 0], [a, e], [a, g], d],
  ]
  for (const [n, p, q, len] of sides)
    panel(
      f,
      c,
      n,
      [
        [p[0], y0, p[1]],
        [q[0], y0, q[1]],
        [q[0], y1, q[1]],
        [p[0], y1, p[1]],
      ],
      [
        [0, y0],
        [len, y0],
        [len, y1],
        [0, y1],
      ],
      len,
      y1,
    )
  panel(
    f,
    c,
    [0, 1, 0],
    [
      [a, y1, g],
      [b, y1, g],
      [b, y1, e],
      [a, y1, e],
    ],
    [
      [0, 0],
      [w, 0],
      [w, d],
      [0, d],
    ],
    w,
    d,
  )
}
