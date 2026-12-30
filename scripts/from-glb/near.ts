/** How far surfaces are from each other. */
import * as THREE from 'three'
import type { Shape, V3 } from './mesh'

interface Box {
  low: V3
  high: V3
  /** Triangles, by their numbers; else two boxes. */
  own?: number[]
  parts?: [Box, Box]
}
const FEW = 6
const EVERY = [0, 1, 2] as const

/** The triangles of some shapes in boxes, each within a larger one, so that only those nearby are looked at. */
export class Surface {
  readonly #corners: Float64Array
  readonly #of: number[] = []
  readonly #root: Box
  readonly #triangle = new THREE.Triangle()
  readonly #ray = new THREE.Ray()
  readonly #found = new THREE.Vector3()

  constructor(readonly shapes: readonly Shape[]) {
    this.#corners = new Float64Array(shapes.reduce((sum, { corners }) => sum + corners.length, 0))
    let at = 0
    for (const [i, { corners }] of shapes.entries()) {
      this.#corners.set(corners, at)
      at += corners.length
      for (let k = 0; k < corners.length; k += 9) this.#of.push(i)
    }
    this.#root = this.#boxed([...this.#of.keys()])
  }

  #boxed(own: number[]): Box {
    const c = this.#corners
    const low = EVERY.map((k) =>
      own.reduce((m, t) => Math.min(m, c[t * 9 + k]!, c[t * 9 + 3 + k]!, c[t * 9 + 6 + k]!), Infinity),
    ) as V3
    const high = EVERY.map((k) =>
      own.reduce((m, t) => Math.max(m, c[t * 9 + k]!, c[t * 9 + 3 + k]!, c[t * 9 + 6 + k]!), -Infinity),
    ) as V3
    if (own.length <= FEW) return { low, high, own }
    const k = EVERY.reduce((a, b) => (high[b] - low[b] > high[a] - low[a] ? b : a))
    const middle = (t: number) => c[t * 9 + k]! + c[t * 9 + 3 + k]! + c[t * 9 + 6 + k]!
    own.sort((a, b) => middle(a) - middle(b))
    const half = own.length >> 1
    return { low, high, parts: [this.#boxed(own.slice(0, half)), this.#boxed(own.slice(half))] }
  }

  #take(t: number): THREE.Triangle {
    const { a, b, c } = this.#triangle
    for (const [i, v] of [a, b, c].entries()) v.fromArray(this.#corners, t * 9 + i * 3)
    return this.#triangle
  }

  /** Metres to the nearest place on it, and the shape that is there. */
  nearest([x, y, z]: V3): { far: number; shape: Shape } {
    const p = new THREE.Vector3(x, y, z)
    let [best, of] = [Infinity, 0]
    const away = ({ low, high }: Box) =>
      Math.max(low[0] - x, 0, x - high[0]) ** 2 +
      Math.max(low[1] - y, 0, y - high[1]) ** 2 +
      Math.max(low[2] - z, 0, z - high[2]) ** 2
    const look = (box: Box) => {
      for (const t of box.own ?? []) {
        const far = this.#take(t).closestPointToPoint(p, this.#found).distanceToSquared(p)
        if (far < best) [best, of] = [far, this.#of[t]!]
      }
      if (!box.parts) return
      const [a, b] = box.parts
      const [near, other] = away(a) < away(b) ? [a, b] : [b, a]
      if (away(near) < best) look(near)
      if (away(other) < best) look(other)
    }
    look(this.#root)
    return { far: Math.sqrt(best), shape: this.shapes[of]! }
  }

  /** Whether something is in the way of who looks from there in this direction. */
  #hides(from: V3, way: V3): boolean {
    this.#ray.origin.fromArray(from)
    this.#ray.direction.fromArray(way)
    const look = (box: Box): boolean => {
      let [near, far] = [0, Infinity]
      for (const k of EVERY) {
        const [a, b] = [(box.low[k] - from[k]) / way[k], (box.high[k] - from[k]) / way[k]]
        near = Math.max(near, Math.min(a, b))
        far = Math.min(far, Math.max(a, b))
      }
      if (near > far) return false
      if (box.parts) return look(box.parts[0]) || look(box.parts[1])
      return box.own!.some((t) => {
        const { a, b, c } = this.#take(t)
        return this.#ray.intersectTriangle(a, b, c, false, this.#found) !== null
      })
    }
    return look(this.#root)
  }

  /** Whether one can see this place on it from above or across the floor: what is within a cushion or below it counts for nobody. */
  isSeen(at: V3): boolean {
    return WAYS.some((way) => !this.#hides(at.map((v, k) => v + way[k]! * 0.0005) as V3, way))
  }
}

/** Evenly in all directions but those into the floor. */
const WAYS = Array.from({ length: 32 }, (_, i): V3 => {
  const z = 1 - (1.35 * (i + 0.5)) / 32
  const [r, turn] = [Math.sqrt(1 - z * z), i * 2.399963 + 0.1]
  return [r * Math.cos(turn), r * Math.sin(turn), z]
})

interface Spot {
  /** The number of its triangle, over all shapes. */
  triangle: number
  /** How much of each corner there is in it. */
  shares: V3
  at: V3
}
export const placesOn = (shapes: readonly Shape[], count: number): V3[] => spotsOn(shapes, count).map(({ at }) => at)

/** Places spread evenly over the surface, always the same ones. */
export function spotsOn(shapes: readonly { corners: ArrayLike<number> }[], count: number): Spot[] {
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const sizes = shapes.flatMap(({ corners }) =>
    Array.from({ length: corners.length / 9 }, (_, t) => {
      a.fromArray(corners, t * 9)
      return b
        .fromArray(corners, t * 9 + 3)
        .sub(a)
        .cross(c.fromArray(corners, t * 9 + 6).sub(a))
        .length()
    }),
  )
  const step = sizes.reduce((sum, one) => sum + one, 0) / count
  const all: Spot[] = []
  let [index, sum] = [0, 0]
  for (const { corners } of shapes)
    for (let t = 0; t < corners.length; t += 9) {
      sum += sizes[index++]!
      while (sum > (all.length + 0.5) * step && all.length < count) {
        let [u, v] = [(all.length * 0.754877666) % 1, (all.length * 0.569840291) % 1]
        if (u + v > 1) [u, v] = [1 - u, 1 - v]
        const at = EVERY.map((k) => corners[t + k]! * (1 - u - v) + corners[t + 3 + k]! * u + corners[t + 6 + k]! * v)
        all.push({ triangle: index - 1, shares: [1 - u - v, u, v], at: at as V3 })
      }
    }
  return all
}

export interface Apart {
  /** Metres between two surfaces, on average from here to there and back. */
  mean: number
  /** Where they are farthest from each other. */
  worst: number
}

export function offBetween(shape: Shape, other: Shape, count = 300, given?: { surface: Surface; points: V3[] }): Apart {
  const [one, otherSurf] = [given?.surface ?? new Surface([shape]), new Surface([other])]
  const [fromOne, fromOther] = [given?.points ?? placesOn([shape], count), placesOn([other], count)]
  const [there, back] = [fromOne.map((at) => otherSurf.nearest(at).far), fromOther.map((at) => one.nearest(at).far)]
  const mean = (all: number[]) => all.reduce((sum, far) => sum + far, 0) / all.length
  return { mean: (mean(there) + mean(back)) / 2, worst: Math.max(...there, ...back) }
}

/** Distance between a shape and a multi-part copy, ignoring hidden seams where sub-parts touch each other. */
export function offVisible(
  shape: Shape,
  others: readonly Shape[],
  count = 600,
  given?: { surface: Surface; points: V3[] },
): Apart {
  const one = given?.surface ?? new Surface([shape])
  const other = new Surface(others)
  const seen = (surface: Surface) => {
    const all = placesOn(surface.shapes, count)
    const visible = all.filter((at) => surface.isSeen(at))
    return visible.length ? visible : all
  }
  const fromOne = given?.points ?? seen(one)
  const [there, back] = [fromOne.map((at) => other.nearest(at).far), seen(other).map((at) => one.nearest(at).far)]
  const mean = (all: number[]) => all.reduce((sum, far) => sum + far, 0) / all.length
  return { mean: (mean(there) + mean(back)) / 2, worst: Math.max(...there, ...back) }
}

export interface Off {
  /** Metres. */
  far: number
  at: V3
  /** What is there, and what is nearest to it on the other side. */
  here: string
  there: string
}

/** From places one can see on `from` to `to`, the farthest first. */
export function offsOf(from: Surface, to: Surface, count = 4000): Off[] {
  return placesOn(from.shapes, count)
    .filter((at) => from.isSeen(at))
    .map((at) => {
      const { far, shape } = to.nearest(at)
      return { far, at, there: shape.name, here: from.nearest(at).shape.name }
    })
    .sort((a, b) => b.far - a.far)
}

const SIDES = { front: [0, 2], side: [1, 2], top: [0, 1] } as const
export type SideName = keyof typeof SIDES

/** What both outlines have in common, as a share of what either has: 1 is the same outline. */
export function overlap(one: readonly Shape[], other: readonly Shape[], side: SideName, cell = 0.004): number {
  const all = [...one, ...other]
  const [a, b] = SIDES[side]
  // A little aside, so that no edge runs through the middle of cells: there rounding would decide.
  const low = [a, b].map((k) => Math.min(...all.map((shape) => shape.low[k])) - 0.37 * cell)
  const high = [a, b].map((k) => Math.max(...all.map((shape) => shape.high[k])))
  const wide = Math.ceil((high[0]! - low[0]!) / cell) + 2
  const filled = (shapes: readonly Shape[]) => {
    const cells = new Uint8Array(wide * (Math.ceil((high[1]! - low[1]!) / cell) + 2))
    for (const { corners } of shapes)
      for (let t = 0; t < corners.length; t += 9)
        covered(
          [0, 3, 6].map((i) => [(corners[t + i + a]! - low[0]!) / cell, (corners[t + i + b]! - low[1]!) / cell]),
          (x, y) => (cells[y * wide + x] = 1),
        )
    return cells
  }
  const [mine, yours] = [filled(one), filled(other)]
  let [both, either] = [0, 0]
  for (let i = 0; i < mine.length; i++) {
    both += mine[i]! & yours[i]!
    either += mine[i]! | yours[i]!
  }
  return both / either
}

/** The cells whose middle a triangle covers, with the shares of its corners there. */
export function covered(corners: number[][], each: (x: number, y: number, shares: V3) => void): void {
  const [[ax, ay], [bx, by], [cx, cy]] = corners as [V3, V3, V3]
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
  if (!area) return
  for (let y = Math.ceil(Math.min(ay, by, cy) - 0.5); y + 0.5 <= Math.max(ay, by, cy); y++)
    for (let x = Math.ceil(Math.min(ax, bx, cx) - 0.5); x + 0.5 <= Math.max(ax, bx, cx); x++) {
      const [px, py] = [x + 0.5, y + 0.5]
      const v = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area
      const w = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area
      if (v >= -1e-9 && w >= -1e-9 && v + w <= 1 + 1e-9) each(x, y, [1 - v - w, v, w])
    }
}
