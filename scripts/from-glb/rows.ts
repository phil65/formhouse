/** What repeats: the other side of a piece, boards one above the other, slats side by side. */
import type { Item } from './fronts'
import { partShapes, type Shape, shapeOf, type V3 } from './mesh'
import { offBetween } from './near'
import type { Axis } from './stretch'

/** Metres two things may differ and count as the same. */
const SAME = 0.004
export const isAlike = (a: Item, b: Item, off = SAME) =>
  a.surface === b.surface &&
  a.part.shape === b.part.shape &&
  (a.part.cut?.length ?? 0) === (b.part.cut?.length ?? 0) &&
  [0, 1, 2].every((k) => Math.abs(a.high[k]! - a.low[k]! - b.high[k]! + b.low[k]!) < off)

export interface Row {
  items: Item[]
  axis: Axis
  /** Metres from one to the next. */
  step: number
}

/** At least so many alike at even distances along an axis; `off` is how far one may be from its place. */
export function rowOf(item: Item, among: readonly Item[], axis: Axis, least: number, off = SAME): Row | undefined {
  const line = among
    .filter(
      (one) => isAlike(item, one) && [0, 1, 2].every((k) => k === axis || Math.abs(one.low[k]! - item.low[k]!) < SAME),
    )
    .toSorted((a, b) => a.low[axis] - b.low[axis])
  if (line.length < least) return undefined
  const step = (line.at(-1)!.low[axis] - line[0]!.low[axis]) / (line.length - 1)
  const isEven = line.every((one, i) => Math.abs(one.low[axis] - line[0]!.low[axis] - i * step) < off)
  return isEven && step > 0.01 ? { items: line, axis, step } : undefined
}

const mirrored = (shape: Shape, axes: readonly number[]): Shape =>
  shapeOf(
    '',
    '',
    '',
    shape.corners.map((v, i) => (axes.includes(i % 3) ? -v : v)),
  )

/** The one on the other side, if it is the same seen in a mirror. */
function twinOf(item: Item, among: Iterable<Item>, axes: readonly number[]): Item | undefined {
  return [...among].find((one) => {
    if (one === item || !isAlike(item, one)) return false
    const isThere = [0, 1, 2].every((k) => {
      const [low, high] = axes.includes(k) ? [-one.high[k]!, -one.low[k]!] : [one.low[k]!, one.high[k]!]
      return Math.abs(item.low[k]! - low) < SAME && Math.abs(item.high[k]! - high) < SAME
    })
    if (!isThere || (item.part.shape === 'box' && !item.part.rotate && !item.part.cut?.length)) return isThere
    const [a, b] = partShapes([item.part, one.part])
    return offBetween(a!, mirrored(b!, axes)).mean < 0.003
  })
}

export type Mirror = 'x' | 'y' | 'xy'
/** Each item once, those to the right and at the back; what it stands for is taken from `rest`. */
export function mirrorsOf(item: Item, rest: Set<Item>): Mirror | undefined {
  const [across, along, both] = [twinOf(item, rest, [0]), twinOf(item, rest, [1]), twinOf(item, rest, [0, 1])]
  const isAside = (k: number) => Math.abs(item.low[k]! + item.high[k]!) > 2 * SAME
  const [x, y] = [across && isAside(0), along && isAside(1)]
  if (x && y && both && both !== across && both !== along) {
    for (const one of [across, along, both]) rest.delete(one!)
    return 'xy'
  }
  if (x) return (rest.delete(across!), 'x')
  if (y) return (rest.delete(along!), 'y')
  return undefined
}

export const middleOf = ({ low, high }: Pick<Item, 'low' | 'high'>) => low.map((v, k) => (v + high[k]!) / 2) as V3
