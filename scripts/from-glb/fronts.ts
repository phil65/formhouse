/** What moves: drawers slide out and doors swing, with all that sits on them, and there is something behind them. */
import type { Cut } from '../../src/house/schema'
import { shiftPart } from './fit'
import type { NamedKind } from './names'
import { partShapes, type Shape, type V3 } from './mesh'
import { around, boxPart, filledBy } from './split'
import type { Room, Thing } from './stretch'

export interface Item extends Thing {
  /** Which surface: what it is made of, and its color. */
  surface: string
  /** The shape of the model it was taken from, and which are alike. */
  from: Shape
  kind: number
  /** Rooms cut out of it, where it can't be made of boards. */
  cuts?: Room[]
}
export type Moves = 'drawer' | 'door' | 'flap'
export interface Front extends Room {
  moves: Moves
  /** The front itself, handles, what is behind it. */
  items: Item[]
  /** -1: the handle is on its left. */
  side: 1 | -1
  /** Whether another one is right beside its hinge. */
  isTight?: boolean
  /** A box behind it that comes out with it: from where to where. */
  tray?: Room
}
export interface Built {
  fronts: Front[]
  /** What stands still. */
  rest: Item[]
}

const MOVES: readonly string[] = ['drawer', 'door', 'flap']
/** Metres one may stand over another and still be within it. */
const SLACK = 0.004
const BOARD = 0.016

export function itemsOf(kinds: readonly NamedKind[]): Item[] {
  const bits = kinds.flatMap(({ bits, what, stuff }, kind) => bits.map((bit) => ({ bit, what, stuff, kind })))
  const built = partShapes(bits.map(({ bit }) => bit.fits[0]!.part))
  return bits.map(({ bit, what, stuff, kind }, i) => {
    const { part } = bit.fits[0]!
    const { low, high } = built[i]!
    // What is a hair beside the middle is in the middle.
    const by = [0, 1].map((k) => (Math.abs(low[k]! + high[k]!) < 0.006 ? -(low[k]! + high[k]!) / 2 : 0))
    const move = (at: V3) => [at[0] + by[0]!, at[1] + by[1]!, at[2]] as V3
    const surface = `${stuff}:${bit.shape.color}`
    return {
      what,
      kind,
      from: bit.from,
      surface,
      part: shiftPart(part, [by[0]!, by[1]!, 0]),
      low: move(low),
      high: move(high),
    }
  })
}

export const roomOf = (rooms: readonly Room[]): Room => ({
  low: [0, 1, 2].map((k) => Math.min(...rooms.map(({ low }) => low[k]!))) as V3,
  high: [0, 1, 2].map((k) => Math.max(...rooms.map(({ high }) => high[k]!))) as V3,
})
/** Seen from the front, one is within the other. */
const isBefore = (one: Room, other: Room, slack = SLACK) =>
  [0, 2].every((k) => one.low[k]! > other.low[k]! - slack && one.high[k]! < other.high[k]! + slack)
const areaOf = ({ low, high }: Room) => (high[0] - low[0]) * (high[2] - low[2])
const middleOf = ({ low, high }: Room) => low.map((v, k) => (v + high[k]!) / 2) as V3

export function movesIn(items: readonly Item[], whole: Room): Built {
  const rest = new Set(items)
  const leaves: { moves: Moves; items: Item[]; room: Room }[] = []
  // A door that was taken apart into its frame is one all the same.
  const parted = new Map<Shape, Item[]>()
  for (const item of items)
    if (MOVES.includes(item.what)) parted.set(item.from, [...(parted.get(item.from) ?? []), item])
  for (const own of parted.values()) leaves.push({ moves: own[0]!.what as Moves, items: own, room: roomOf(own) })
  leaves.sort((a, b) => areaOf(b.room) - areaOf(a.room))
  const fronts: Front[] = []
  for (const { moves, items: own, room } of leaves) {
    const [w, d, h] = room.high.map((v, k) => v - room.low[k]!) as V3
    // A drawer may be one piece with its box.
    const deep = moves === 'drawer' ? whole.high[1] - whole.low[1] : 0.6 * Math.max(w, h)
    const isFront = w > 0.08 && h > 0.05 && d < deep && middleOf(room)[1] < 0.1 * whole.high[1]
    if (!isFront || fronts.some((one) => isBefore(room, one))) {
      for (const item of own) item.what = 'panel'
      continue
    }
    const carried = [...rest].filter((item) => own.includes(item) || goesWith(item, room, moves))
    for (const item of carried) rest.delete(item)
    attach(carried, room)
    fronts.push({ ...room, moves, items: carried, side: sideOf(carried, room) })
  }
  fronts.sort((a, b) => a.low[2] - b.low[2] || a.low[0] - b.low[0])
  pairUp(fronts)
  for (const one of fronts) {
    const hinge = one.side > 0 ? one.low[0] : one.high[0]
    one.isTight = fronts.some(({ low, high }) => Math.abs((one.side > 0 ? high[0] : low[0]) - hinge) < 0.04)
  }
  const { still, trays } = hollowed(fronts, [...rest], whole)
  const ready = fronts.map((front, i): Front => {
    const tray = trays[i]
    // One box is as good as another, and all drawers have the same then.
    const isBehind = ({ low, what }: Item) => low[1] > front.high[1] - 0.004 && what !== 'handle'
    return tray ? { ...front, tray, items: front.items.filter((item) => !isBehind(item)) } : front
  })
  return { fronts: ready, rest: still }
}

function goesWith(item: Item, front: Room, moves: Moves): boolean {
  const [x, , z] = middleOf(item)
  if (item.what === 'handle') {
    const isOn =
      x > front.low[0] - 0.01 && x < front.high[0] + 0.01 && z > front.low[2] - 0.015 && z < front.high[2] + 0.015
    return isOn && item.low[1] < front.high[1] + 0.01 && item.high[1] > front.low[1] - 0.06
  }
  if (!isBefore(item, front)) return false
  // In front of a door or in it; behind a drawer its box.
  return moves === 'drawer' ? item.low[1] > front.low[1] - 0.06 : middleOf(item)[1] < front.high[1] + 0.002
}

/** A handle that hangs some millimetres before its door is on it. */
function attach(items: readonly Item[], front: Room): void {
  const grips = items.filter(({ what }) => what === 'handle')
  const gap = front.low[1] - Math.max(...grips.map(({ high }) => high[1]))
  if (!grips.length || gap < 0.0005 || gap > 0.01) return
  const move = ([x, y, z]: V3): V3 => [x, y + gap, z]
  for (const item of grips)
    Object.assign(item, {
      low: move(item.low),
      high: move(item.high),
      part: { ...item.part, at: move(item.part.at as V3) },
    })
}

function sideOf(items: readonly Item[], front: Room): 1 | -1 {
  const grips = items.filter(({ what }) => what === 'handle')
  if (!grips.length) return 1
  return middleOf(roomOf(grips))[0] < middleOf(front)[0] - 0.02 ? -1 : 1
}

/** Two doors side by side without handles open from the middle. */
function pairUp(fronts: Front[]): void {
  for (const one of fronts)
    for (const other of fronts) {
      const isPair =
        one.moves === 'door' &&
        other.moves === 'door' &&
        Math.abs(one.high[0] - other.low[0]) < 0.02 &&
        Math.abs(one.low[2] - other.low[2]) < 0.02
      const isBare = ![...one.items, ...other.items].some(({ what }) => what === 'handle')
      if (isPair && isBare) [one.side, other.side] = [1, -1]
    }
}

/** A solid block behind a front becomes boards around a room, and a drawer gets its box where there is room for one. */
function hollowed(
  fronts: readonly Front[],
  rest: readonly Item[],
  whole: Room,
): { still: Item[]; trays: (Room | undefined)[] } {
  let still = [...rest]
  for (const block of rest) {
    const { part, low, high } = block
    const isBox = part.shape === 'box' && !part.rotate
    const isSolid = isBox || (part.shape === 'outline' && block.what === 'body')
    if (!isSolid || high[1] - low[1] < 0.12) continue
    const before = fronts.filter((front) => {
      const [x, , z] = middleOf(front)
      const isBehind = x > low[0] && x < high[0] && z > low[2] && z < high[2] && high[1] > front.high[1] + 0.1
      return isBehind && low[1] < front.high[1] + 0.03
    })
    if (!before.length) continue
    const holes = before.map((front): Room => {
      const inner = [front.low, front.high].map((one, end) =>
        one.map((v, k) => {
          const inset = v + (end ? -0.012 : 0.012)
          return end ? Math.min(inset, high[k]! - BOARD) : Math.max(inset, low[k]! + BOARD)
        }),
      ) as [V3, V3]
      inner[0][1] = low[1]
      inner[1][1] = high[1] - 0.012
      return { low: inner[0], high: inner[1] }
    })
    if (!isBox) {
      // One room for all that are above each other: how many there are may change.
      const columns = new Map<number, Room[]>()
      for (const hole of holes) columns.set(Math.round(hole.low[0] * 100), [...(columns.get(Math.round(hole.low[0] * 100)) ?? []), hole]) // prettier-ignore
      const cuts = [...columns.values()]
        .map(roomOf)
        .map((hole) => ({ ...hole, low: [hole.low[0], hole.low[1] - 0.02, hole.low[2]] as V3 }))
      still = still.map((one) => (one === block ? { ...block, cuts } : one))
      continue
    }
    const levels = [0, 1, 2].map((k) =>
      [...new Set([low[k]!, high[k]!, ...holes.flatMap((hole) => [hole.low[k]!, hole.high[k]!])])].toSorted(
        (a, b) => a - b,
      ),
    )
    const boards = filledBy(levels, (...cell) => {
      const at = cell.map((i, k) => (levels[k]![i]! + levels[k]![i + 1]!) / 2)
      return !holes.some((hole) => at.every((v, k) => v > hole.low[k]! && v < hole.high[k]!))
    })
    still = still.filter((one) => one !== block)
    for (const [from, to] of boards) {
      const own = boxPart([from, to])
      still.push({ ...block, part: own, low: from, high: to, what: boardName({ low: from, high: to }, block) })
    }
    // Something stands on something behind a high door.
    for (const [i, front] of before.entries())
      if (front.moves === 'door' && front.high[2] - front.low[2] > 0.45) {
        const { low: a, high: b } = holes[i]!
        const middle = (a[2] + b[2]) / 2
        const board: Room = { low: [a[0], a[1] + 0.03, middle - 0.008], high: [b[0], b[1], middle + 0.008] }
        still.push({ ...block, ...board, part: boxPart([board.low, board.high]), what: 'shelf' })
      }
  }
  const solid = still.map(
    ({ part, cuts = [] }) =>
      partShapes([cuts.length ? { ...part, cut: cuts.map(({ low, high }) => boxPart([low, high]) as Cut) } : part])[0]!,
  )
  const trays = fronts.map((front) => {
    if (front.moves !== 'drawer' || front.high[1] - front.low[1] > 0.1) return undefined
    const back = Math.max(...still.map(({ high }) => high[1]), whole.high[1] - 0.05) - 0.03
    for (let deep = Math.min(0.5, back - front.high[1]); deep > 0.12; deep -= 0.04) {
      const tray: Room = {
        low: [front.low[0] + 0.02, front.high[1], front.low[2] + 0.015],
        high: [front.high[0] - 0.02, front.high[1] + deep, front.high[2] - 0.03],
      }
      if (tray.high[2] - tray.low[2] > 0.03 && isFree(tray, solid)) return tray
    }
    return undefined
  })
  return { still, trays }
}

function boardName({ low, high }: Room, whole: Room): string {
  const [w, d, h] = high.map((v, k) => v - low[k]!) as V3
  if (d < Math.min(w, h)) return 'back'
  if (w < h) return low[0] < whole.low[0] + 0.001 || high[0] > whole.high[0] - 0.001 ? 'side' : 'divider'
  return high[2] > whole.high[2] - 0.001 ? 'top' : low[2] < whole.low[2] + 0.001 ? 'floor' : 'ledge'
}

/** Whether nothing solid is there. */
function isFree({ low, high }: Room, solid: readonly Shape[]): boolean {
  const near = solid.filter((one) => [0, 1, 2].every((k) => one.low[k]! < high[k]! && one.high[k]! > low[k]!))
  const shares = [0.02, 0.26, 0.5, 0.74, 0.98]
  return near.every((one) =>
    shares.every((u) =>
      shares.every((v) =>
        shares.every(
          (w) => around(one, [u, v, w].map((share, k) => low[k]! + share * (high[k]! - low[k]!)) as V3) < 0.5,
        ),
      ),
    ),
  )
}
