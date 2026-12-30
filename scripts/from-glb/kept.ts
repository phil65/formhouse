/** What a model was taken apart into, as a file: this takes the longest and is the same each time. */
import type { Part } from '../../src/house/schema'
import type { Fit } from './fit'
import { type Shape, shapeOf } from './mesh'
import type { Kind } from './pieces'

interface KeptBit {
  /** The number of the shape it is of. */
  from: number
  /** Its own triangles, where it is only a part of that one. */
  corners?: number[]
  fits: { part: Part; mean: number; worst: number }[]
}
export type Kept = KeptBit[][]

export const keptOf = (kinds: readonly Kind[], shapes: readonly Shape[]): Kept =>
  kinds.map((kind) =>
    kind.map(({ shape, from, fits }) => {
      const corners =
        shape.corners.length === from.corners.length
          ? undefined
          : [...shape.corners].map((v) => Math.round(v * 1e5) / 1e5)
      return { from: shapes.indexOf(from), ...(corners && { corners }), fits: fits.slice(0, 3) as Fit[] }
    }),
  )

export const kindsOf = (kept: Kept, shapes: readonly Shape[]): Kind[] =>
  kept.map((kind) =>
    kind.map(({ from, corners, fits }) => {
      const whole = shapes[from]!
      const shape = corners ? shapeOf(whole.name, whole.color, whole.material, corners, whole.metal) : whole
      return { shape, from: whole, fits }
    }),
  )
