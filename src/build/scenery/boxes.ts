/** The boxes of a house: which of their faces nobody sees, for they lie against a wall or in another box. */
import type { HouseObject, Part, Rect } from '../../house/schema.js'
import { add, type Frame, type V3 } from '../geometry.js'

/** From its south-western lower corner to its north-eastern upper one, in the house's own coordinates. */
export type Solid = [west: number, south: number, low: number, east: number, north: number, high: number]

/** A box of a thing where it stands: `a` along its width, `b` up, `c` out of its front, from the middle of its lower edge. */
export interface Beam {
  part: Part
  frame: Frame
  size: V3
  /** Not there when it leans or stands askew. */
  solid?: Solid
}

/** Metres: two faces closer than this lie on each other, for sizes are rounded. */
const CLOSE = 0.003

export function beamsOf({ position, rotation, lift = 0, parts = [] }: HouseObject): Beam[] {
  const turn = (rotation * Math.PI) / 180
  const side: V3 = [Math.cos(turn), Math.sin(turn), 0]
  const back: V3 = [-side[1], side[0], 0]
  return parts.map((part) => {
    const { size, at: [x, y, z] = [0, 0, 0], rotate } = part
    const [w, d, h] = size!
    const lean = ((Array.isArray(rotate) ? rotate[1] : 0) * -Math.PI) / 180
    const [c, s] = [Math.cos(lean), Math.sin(lean)]
    const origin = add(add([...position, lift + z], side, x), back, y)
    const frame: Frame = {
      origin,
      a: [side[0] * c, side[1] * c, s],
      b: [-side[0] * s, -side[1] * s, c],
      c: [-back[0], -back[1], 0],
    }
    if (lean || rotation % 90) return { part, frame, size: size! }
    const [halfX, halfY] = rotation % 180 ? [d / 2, w / 2] : [w / 2, d / 2]
    const [px, py, pz] = origin
    return { part, frame, size: size!, solid: [px - halfX, py - halfY, pz, px + halfX, py + halfY, pz + h] }
  })
}

/** The house itself, up to its eaves. */
export const solidOf = ([west, south, east, north]: Rect, low: number, high: number): Solid => [west, south, low, east, north, high] // prettier-ignore

/** The six ways out of a box in the order in which `plate` draws its faces: front, back, below, right, above, left. */
const outOf = ({ a, b, c }: Frame): V3[] => {
  const turned = ([x, y, z]: V3): V3 => [-x, -y, -z]
  return [c, turned(c), turned(b), a, b, turned(a)]
}

/** Which faces of a box one may see: not those that are wholly within one of the others a little way out. */
export function seenOf({ solid, frame }: Beam, others: readonly Solid[]): (face: number) => boolean {
  if (!solid) return () => true
  const near = others.filter((one) => {
    if (one === solid) return false
    for (let k = 0; k < 3; k++) {
      if (!(one[k]! <= solid[k + 3]! + CLOSE && one[k + 3]! >= solid[k]! - CLOSE)) return false
    }
    return true
  })
  const seen = outOf(frame).map((out) => {
    const k = out.findIndex((n) => Math.abs(n) > 0.5)
    const at = out[k]! > 0 ? solid[k + 3]! + CLOSE : solid[k]! - CLOSE
    return !near.some((one) =>
      [0, 1, 2].every((i) =>
        i === k
          ? one[i]! <= at && one[i + 3]! >= at
          : one[i]! <= solid[i]! + CLOSE / 2 && one[i + 3]! >= solid[i + 3]! - CLOSE / 2,
      ),
    )
  })
  return (face) => seen[face]!
}
