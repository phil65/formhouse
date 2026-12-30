/** Rooms into the rows of a skeleton, as houses go on the plots of a way: what belongs at a place first, then the rest. */
import type { Rect } from '../../house/schema.js'
import { chance, cm } from '../dice.js'
import type { BuildingKind, Lie } from './kinds.js'
import type { End, Row, Skeleton } from './skeleton.js'

/** A row takes rooms that are so many metres too wide together: they give in a little. */
const SQUEEZE = 0.5

export interface Placed {
  id: string
  /** Its name in the table of the building. */
  kind: string
  rect: Rect
  /** The corridor its door leads to, by its place in the skeleton. */
  lane: number
}

export interface Settled {
  rooms: Placed[]
  /** The skeleton's parts, longer where a hall stands at an end. */
  parts: Rect[]
  /** How many rooms nobody asked for fill what the rows with windows had left: a room to stay in could lie there. */
  spare: number
  /** Those, and the ones in the dark rows where a wing leaves that are more than is usual there. */
  unasked: number
}

interface Line {
  row: Row
  long: number
  kinds: string[]
  sum: number
}

const along = ({ face }: Row): 0 | 1 => (face % 2 ? 1 : 0)

/** The rooms of a row side by side, spread over all of it. */
function cut({ row, long, kinds, sum }: Line, { rooms }: BuildingKind): Omit<Placed, 'id'>[] {
  const axis = along(row)
  let at = 0
  return kinds.map((kind, i) => {
    const from = cm(row.rect[axis] + (at * long) / sum)
    at += rooms[kind]!.wide
    const to = i === kinds.length - 1 ? row.rect[axis + 2]! : cm(row.rect[axis] + (at * long) / sum)
    const rect: Rect = [...row.rect]
    rect[axis] = from
    rect[axis + 2] = to
    return { kind, rect, lane: row.lane }
  })
}

/** A hall across the end of a corridor, as wide as the building is there. */
function beyond({ rect: [w, s, e, n], side }: End, far: number): Rect {
  if (side === 3) return [cm(w - far), s, w, n]
  if (side === 1) return [e, s, cm(e + far), n]
  return [w, n, e, cm(n + far)]
}

const union = ([a, b, c, d]: Rect, [w, s, e, n]: Rect): Rect => [
  Math.min(a, w),
  Math.min(b, s),
  Math.max(c, e),
  Math.max(d, n),
]

/** What is still to place, and the rows as far as they are filled. */
class Filling {
  readonly lines: Line[]
  readonly left: Record<string, number>

  constructor(
    rows: Row[],
    wanted: Record<string, number>,
    readonly building: BuildingKind,
  ) {
    this.left = { ...wanted }
    this.lines = rows.map((row) => {
      const [w, s, e, n] = row.rect
      return { row, long: along(row) ? n - s : e - w, kinds: [], sum: 0 }
    })
  }

  /** A room to stay in goes nowhere without an outer wall. */
  fits(line: Line, name: string): boolean {
    const { light, wide } = this.building.rooms[name]!
    return !(line.row.inner && light) && line.sum + wide <= line.long + SQUEEZE
  }

  put(line: Line, name: string) {
    line.kinds.push(name)
    line.sum += this.building.rooms[name]!.wide
  }

  take(line: Line, name: string): boolean {
    if (!this.left[name] || !this.fits(line, name)) return false
    this.left[name]--
    this.put(line, name)
    return true
  }
}

/**
 * What belongs at the front door or where corridors meet: one of each kind in turns around the places there are, so every
 * wing has toilets before one has them on both sides. `but` is a kind that waits for what the other rooms leave.
 */
function deal(filling: Filling, at: Lie, but?: string) {
  const { rooms, entrance } = filling.building
  const here = filling.lines.filter((line) => line.row.at === at)
  const there = [...here.filter(({ row }) => !row.second), ...here.filter(({ row }) => row.second)]
  const names = Object.keys(rooms).filter((name) => rooms[name]!.at === at && name !== but)
  const own = [...names.filter((name) => name === entrance), ...names.filter((name) => name !== entrance)]
  const next: Record<string, number> = {}
  for (let round = Math.max(0, ...own.map((name) => filling.left[name] ?? 0)); round > 0 && there.length; round--)
    for (const name of own)
      for (let i = 0; i < there.length; i++) {
        const turn = ((next[name] ?? 0) + i) % there.length
        if (filling.take(there[turn]!, name)) {
          next[name] = turn + 1
          break
        }
      }
}

/**
 * How many of the room that fills what is left a dark row has by itself: beside the half of what is usual where corridors
 * meet, the other half being on the other side of the wing.
 */
function usualIn({ row, long }: Line, { rooms, spare }: BuildingKind): number {
  if (!row.inner) return 0
  const all = Object.values(rooms).reduce((sum, { at, usual, wide }) => sum + (at === 'junction' ? usual * wide : 0), 0)
  return Math.max(0, Math.floor((long - all / 2 + SQUEEZE) / rooms[spare]!.wide))
}

/**
 * The rest, the large ones first: each where it leaves whole bays, and among such rows in the order of the seed. Then the
 * room that fills what is left. Says whether all have a place, and how many of the last nobody asked for.
 */
function spread(filling: Filling, seed: number): Pick<Settled, 'spare' | 'unasked'> | undefined {
  const { lines, left, building } = filling
  const { rooms, bay, spare } = building
  const queue = Object.keys(rooms)
    .filter((name) => rooms[name]!.at !== 'end')
    .sort((a, b) => rooms[b]!.wide - rooms[a]!.wide)
  const rank = new Map(lines.map((line, i) => [line, chance(seed, 'row', i)]))
  const waste = (line: Line, name: string) => {
    const over = (((line.long - line.sum - rooms[name]!.wide) % bay) + bay) % bay
    return cm(Math.min(over, bay - over))
  }
  for (const name of queue)
    while (left[name]) {
      const [best] = lines
        .filter((line) => filling.fits(line, name))
        .sort((a, b) => waste(a, name) - waste(b, name) || rank.get(a)! - rank.get(b)!)
      if (!best) return
      filling.take(best, name)
    }
  let [loose, dark] = [0, 0]
  for (const line of lines) {
    let more = 0
    for (; filling.fits(line, spare); more++) filling.put(line, spare)
    if (line.row.inner) dark += Math.max(0, more - usualIn(line, building))
    else loose += more
  }
  return lines.every((line) => line.kinds.length) ? { spare: loose, unasked: loose + dark } : undefined
}

/** The halls across the ends of corridors, the first one at the end `first` says, and the parts they make longer. */
function hallsAt({ ends, parts }: Skeleton, { left, building }: Filling, first: number) {
  const names = Object.keys(building.rooms).filter((name) => building.rooms[name]!.at === 'end')
  const halls = names.flatMap((name) => Array.from({ length: left[name] ?? 0 }, () => name))
  if (halls.length > ends.length) return
  const grown = parts.map((part): Rect => [...part])
  const rooms = halls.map((kind, i) => {
    const end = ends[(first + i) % ends.length]!
    const rect = beyond(end, building.rooms[kind]!.wide)
    grown[end.part] = union(grown[end.part]!, rect)
    return { kind, rect, lane: end.lane }
  })
  return { rooms, parts: grown }
}

/**
 * All rooms that are wanted in a skeleton, or nothing when it is too small for them. `first` says which end the first hall
 * takes; the seed says which rows are filled first and from which side. Storerooms somebody asked for lie where corridors
 * meet; where a larger room has no place then, they wait for what the others leave.
 */
export function settle(
  skeleton: Skeleton,
  wanted: Record<string, number>,
  building: BuildingKind,
  seed: number,
  first = 0,
): Settled | undefined {
  const fill = (late?: string) => filled(skeleton, wanted, building, seed, first, late)
  return fill() ?? (wanted[building.spare] ? fill(building.spare) : undefined)
}

function filled(
  skeleton: Skeleton,
  wanted: Record<string, number>,
  building: BuildingKind,
  seed: number,
  first: number,
  late?: string,
): Settled | undefined {
  const filling = new Filling(skeleton.rows, wanted, building)
  deal(filling, 'door')
  deal(filling, 'junction', late)
  if (filling.left[building.entrance]) return
  const spare = spread(filling, seed)
  const halls = hallsAt(skeleton, filling, first)
  if (!spare || !halls) return
  const names = Object.keys(building.rooms)
  const inRows = filling.lines.flatMap((line, i) => {
    // At the front door in the order of the table, the entrance between the others.
    if (line.row.at === 'door') line.kinds.sort((a, b) => names.indexOf(a) - names.indexOf(b))
    if (chance(seed, 'from', i) < 0.5) line.kinds.reverse()
    return cut(line, building)
  })
  const numbers: Record<string, number> = {}
  const rooms = [...inRows, ...halls.rooms].map((room) => {
    const n = (numbers[room.kind] = (numbers[room.kind] ?? 0) + 1)
    return { id: n > 1 ? `${room.kind}-${n}` : room.kind, ...room }
  })
  return { rooms, parts: halls.parts, ...spare }
}
