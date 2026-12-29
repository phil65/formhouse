/** What opens on the furniture of the catalog: one table of its doors and drawers, for the picture and for the check. */
import { type Box, objectSize } from './catalog.js'
import type { HouseObject, Joint, P2, P3 } from './schema.js'

/** A door or a drawer: how it moves, and the box it fills when it is shut, both in the frame of the thing. */
export interface Front {
  joint: Joint
  box: Box
}

/**
 * Columns and rows of pieces about as large as `piece` that fill an area: at most about `most`, and larger ones in an
 * area that would take more. So a size in centimetres is only odd to look at.
 */
export function grid([w, h]: P2, piece: P2, most: number): P2 {
  const count = (by: number): P2 => [
    Math.max(1, Math.round(w / (piece[0] * by))),
    Math.max(1, Math.round(h / (piece[1] * by))),
  ]
  const [columns, rows] = count(1)
  return count(Math.max(1, Math.sqrt((columns * rows) / most)))
}

/** The middles of `count` pieces side by side that fill the width but a little at both ends. */
const middles = (count: number, width: number, each: number) =>
  Array.from({ length: count }, (_, i) => -width / 2 + (width - count * each) / 2 + (i + 0.5) * each)

/** Of doors side by side in pairs, whether the one with this number has its hinge on the left. One alone has it there. */
const isLeft = (i: number) => i % 2 === 0

/** Wide open; one whose hinge is beside that of the next door only as far as both have room. */
const WIDE = 100
const NARROW = 90

/** A door on its outer edge, by the box it fills. */
function door(name: string, box: Box, left: boolean, turn = WIDE): Front {
  const [x, y] = [left ? box.min[0] : box.max[0], box.min[1]]
  return { joint: { name, at: [x, y, 0], turn: left ? -turn : turn }, box }
}

const across = (x: number, width: number, y: P2, z: P2): Box => ({
  min: [x - width / 2, y[0], z[0]],
  max: [x + width / 2, y[1], z[1]],
})

function wardrobe([w, d, h]: P3): Front[] {
  const count = Math.max(1, Math.round(w / 0.5))
  const each = (w - 0.03) / count
  const front = 0.03 - d / 2
  return middles(count, w, each).map((x, i) => {
    const isOuter = isLeft(i) ? i === 0 : i === count - 1
    const box = across(x, each - 0.01, [front - 0.036, front], [0.095, h - 0.055])
    return door(`door ${i + 1}`, box, isLeft(i), isOuter ? WIDE : NARROW)
  })
}

/** The feet of a dresser. */
export const DRESSER_LEG = 0.12

/** Row by row from the top, each from the left. */
function dresser([w, d, h]: P3): Front[] {
  const [columns, rows] = grid([w, h - DRESSER_LEG], [0.65, 0.24], 320)
  const [wide, high] = [(w - 0.06) / columns, (h - DRESSER_LEG - 0.05) / rows]
  // Out to the front, however shallow it is.
  const out = Math.max(0.02, (d - 0.1) * 0.75)
  return Array.from({ length: rows }, (_, row) =>
    middles(columns, w, wide).map((x, column): Front => {
      const low = DRESSER_LEG + 0.016 + (rows - 1 - row) * high
      const box = across(x, wide - 0.014, [-d / 2 - 0.012, 0.034 - d / 2], [low, low + high - 0.014])
      return { joint: { name: `drawer ${row + 1}.${column + 1}`, by: [0, -out, 0] }, box }
    }),
  ).flat()
}

/** The door of its oven. */
function stove([w, d, h]: P3): Front[] {
  const front = 0.017 - d / 2
  const box = across(0, w - 0.01, [front, front + 0.026], [0.2, 0.2 + h * 0.52])
  return [{ joint: { name: 'door', at: [0, front, 0.2], axis: 'x', turn: 90 }, box }]
}

/** Up to where the freezer of a fridge goes; a low one has none. */
export const freezerOf = (height: number): number => (height > 1.2 ? height * 0.36 : 0.03)

function fridge([w, d, h]: P3): Front[] {
  const split = freezerOf(h)
  const y: P2 = [0.0025 - d / 2, 0.0575 - d / 2]
  const main = door('door', across(0, w, y, [split + 0.004, h - 0.004]), false)
  return h > 1.2 ? [main, door('freezer', across(0, w, y, [0.05, split - 0.005]), false)] : [main]
}

const FRONTS: Record<string, (size: P3) => Front[]> = { wardrobe, dresser, stove, fridge }

/** More doors and drawers than that are only drawn: a size in centimetres would have hundreds. */
const MOST = 24

/** The doors and drawers of a type of the catalog, whether they open or are too many for that. */
export function frontsOf(object: Pick<HouseObject, 'type' | 'size'>): { fronts: Front[]; open: boolean } {
  const fronts = Object.hasOwn(FRONTS, object.type) ? FRONTS[object.type]!(objectSize(object)) : []
  return { fronts, open: fronts.length <= MOST }
}
