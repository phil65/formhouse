/** What stands above each other at even distances, so that there can be more or fewer of it: drawers, shelves. */
import type { Front, Item } from './fronts'
import type { Leaf } from './leaves'
import { isAlike, middleOf } from './rows'
import type { Room } from './stretch'
import { minus, plus, sum } from './sums'

/** Metres two drawers may differ in height and still count as equal: nobody sees more or less than that. */
const LOOSE = 0.012

export const isBoard = ({ low, high, part }: Item, whole: Room) =>
  high[2] - low[2] < 0.06 &&
  high[0] - low[0] > 0.3 * (whole.high[0] - whole.low[0]) &&
  high[1] - low[1] > 0.1 &&
  !part.rotate

/** Whether something lies between two boards; what goes past both doesn't count. */
export function isBetween(one: Item, first: Item, last: Item): boolean {
  const isOver = [0, 1].every((k) => one.low[k]! < first.high[k]! - 0.005 && one.high[k]! > first.low[k]! + 0.005)
  const isThrough = one.low[2] < first.high[2] + 0.01 && one.high[2] > last.low[2] - 0.01
  return isOver && !isThrough && one.low[2] < last.low[2] - 0.005 && one.high[2] > first.high[2] + 0.005
}

/** Fronts that stand above each other at even distances, the same in each column. */
export function inRows(leaf: Leaf, still: readonly Item[]) {
  const columns: { front: Front; call: Leaf['calls'][number] }[][] = []
  for (const [i, front] of leaf.fronts.entries()) {
    const one = { front, call: leaf.calls[i]! }
    const same = columns.find(([first]) => Math.abs(first!.front.low[0] - front.low[0]) < 0.004)
    if (same) same.push(one)
    else columns.push([one])
  }
  for (const column of columns) column.sort((a, b) => a.front.low[2] - b.front.low[2])
  columns.sort((a, b) => a[0]!.front.low[0] - b[0]!.front.low[0])
  const [column] = columns
  const count = column!.length
  if (count < 2 || columns.some((one) => one.length !== count)) return undefined
  const [first, last] = [column![0]!, column!.at(-1)!]
  const tall = ({ low, high }: Front) => high[2] - low[2]
  const pitch = (last.front.low[2] - first.front.low[2]) / (count - 1)
  const isEven = columns.every((one) =>
    one.every(
      ({ front }, i) =>
        Math.abs(front.low[2] - first.front.low[2] - i * pitch) < LOOSE &&
        Math.abs(tall(front) - tall(first.front)) < LOOSE,
    ),
  )
  if (!isEven || pitch < tall(first.front) - 0.002) return undefined
  const all = columns.flat().map(({ front }) => front)
  const gap = Math.max(
    0.002,
    Math.round((pitch - all.reduce((all, front) => all + tall(front), 0) / all.length) * 1000) / 1000,
  )
  const from = first.call.z
  const total = plus(minus(plus(last.call.z, last.call.high), from), sum(gap))
  // Boards that lie between the drawers.
  const startOf = (item: Item) => Math.round((item.low[2] - first.front.low[2]) / pitch)
  const others: { item: Item; more: number; line: Item[] }[] = []
  const seen = new Set<Item>()
  for (const item of still) {
    if (seen.has(item) || item.high[2] - item.low[2] > 0.06) continue
    const line = still.filter(
      (one) => isAlike(item, one, LOOSE) && [0, 1].every((k) => Math.abs(one.low[k]! - item.low[k]!) < 0.004),
    )
    for (const one of line) seen.add(one)
    line.sort((a, b) => a.low[2] - b.low[2])
    const runs = line.map((from) =>
      line.filter((one) => {
        const steps = (one.low[2] - from.low[2]) / pitch
        return steps > -0.01 && Math.abs(steps - Math.round(steps)) * pitch < LOOSE
      }),
    )
    const run = runs.reduce((most, one) => (one.length > most.length ? one : most))
    const isInside = middleOf(run[0]!)[2] > first.front.low[2] - pitch && middleOf(run[0]!)[2] < last.front.high[2]
    if (isInside && run.length > 1 && Math.abs(run.length - count) <= 1)
      others.push({ item: run[0]!, more: run.length - count, line: run })
  }
  const taken = new Set(others.flatMap((one) => one.line))
  const inTheWay = still.find(
    (one) =>
      !taken.has(one) &&
      all.some(
        (front) =>
          one.low[0] < front.high[0] - 0.02 && one.high[0] > front.low[0] + 0.02 && one.high[1] > front.high[1] + 0.02,
      ) &&
      one.high[2] - one.low[2] < pitch &&
      middleOf(one)[2] > first.front.low[2] + 0.02 &&
      middleOf(one)[2] < last.front.high[2] - 0.02,
  )?.what
  return {
    columns: columns.map((one) => one.map(({ call }) => call)),
    count,
    gap,
    from,
    total,
    others,
    startOf,
    inTheWay,
  }
}
