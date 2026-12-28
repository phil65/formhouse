/** The timber in front of a wall, as a piece made of parts: the format of houses knows no frames. */
import type { HouseObject, P2, Part } from '../../house/schema.js'
import { SLAB } from '../../house/schema.js'
import { cm } from '../dice.js'
import { type Face, THICK } from './plan.js'

const BEAM = 0.16
const DEEP = 0.05
/** Shorter than this nothing is put in. */
const SHORT = 0.3
const OUTWARD: P2[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]

export function frameOf(face: Face, level: number, surface: string): HouseObject {
  const { bays, bay, length, turn, from, to, floor, top: wallTop } = face
  const attic = floor === 'attic'
  // Up to the next floor, so that no plaster shows between two frames.
  const top = (at: number) => (attic ? wallTop(at) - 0.08 : wallTop(at) + SLAB - 0.02)
  const parts: Part[] = []
  const add = (at: number, bottom: number, wide: number, high: number, tilt = 0) =>
    parts.push({
      shape: 'box',
      size: [cm(wide), DEEP, cm(high)],
      at: [cm(at - length / 2), 0, cm(bottom)],
      ...(tilt && { rotate: [0, cm(tilt), 0] as [number, number, number] }),
      surface,
    })
  const post = (at: number) => {
    const high = Math.min(top(at - BEAM / 2), top(at + BEAM / 2))
    if (high > SHORT) add(at, 0, BEAM, high)
  }
  const beam = (at: number, middle: number, wide: number, thick = BEAM) => add(at, middle - thick / 2, wide, thick)

  for (const [j, { at, fill }] of bays.entries()) {
    if (j) post(at - bay / 2)
    if (fill !== 'door' && fill !== 'gate') beam(at, 0.08, bay)
    const room = Math.min(top(at - bay / 2), top(at + bay / 2))
    if (fill === 'rail' && room > 1.3) beam(at, attic ? 1.1 : wallTop(at) / 2, bay, 0.13)
    if (fill === 'brace' && room > 1.5) {
      const [w, h] = [bay - BEAM, room - 0.1]
      const steep = (Math.atan2(h, w) * 180) / Math.PI
      const long = Math.sqrt(w * w + h * h) - 0.12
      add(at, h / 2 + 0.03 - 0.07, long, 0.14, j < bays.length / 2 ? -steep : steep)
    }
    // Above and below a window.
    if (fill === 'window') for (const high of [0.86, 2.14]) if (high < room - 0.1) beam(at, high, bay, 0.12)
  }
  if (!attic) {
    // At the corners they cover the end of the wall.
    for (const at of [-THICK / 2 + BEAM / 2, length + THICK / 2 - BEAM / 2]) post(at)
    beam(length / 2, wallTop(0) + SLAB / 2, length + THICK, SLAB)
  } else {
    const high = wallTop(length / 2)
    for (const share of [0.5, 0.78]) beam(length / 2, high * share, length * (1 - share) - 0.1, 0.14)
  }
  const [dx, dy] = OUTWARD[turn]!
  const off = THICK / 2 + DEEP / 2
  return {
    id: `frame-${face.id}`,
    type: 'custom',
    name: 'Timber frame',
    position: [cm((from[0] + to[0]) / 2 + dx * off), cm((from[1] + to[1]) / 2 + dy * off)],
    rotation: turn * 90,
    lift: level,
    parts,
  }
}
