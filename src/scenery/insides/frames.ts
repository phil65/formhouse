/**
 * Where the stairs may go, and what is around them on each storey: a hall in which they begin and end, and blocks beside it that are
 * rooms or several of them. Without stairs the hall, or the room one comes into, begins at the front door. All that is possible is
 * looked at in steps, and a handful of the best is handed on: what the rooms are to be decides between them (`fill.ts`).
 */
import type { P2, Rect } from '../../house/schema.js'
import type { Steps } from '../../steps.js'
import { cm, mm } from '../dice.js'
import { DOOR_WALL, isFree, THIN } from './walls.js'
import { type Edge, EDGES, type Hole, type Shell, spanOf, turnedPoint, turnedRect, turnedShell } from './shell.js'

/** Between things and walls. */
const GAP = 0.01
/** Metres to stand on before the first step, which is also where the flight from below ends. */
const LANDING = 1
/** Where the stairs have no more room than their width: enough for a door beside them. */
const NARROW_LANDING = 1.25
const BEFORE_DOOR = 1
/** Width of the stairs, both flights. */
const STAIRS_WIDE = 1.8
/** Beside stairs one can walk where there is so much room. */
const BESIDE = 0.95

/** Metres: no block is less deep, that is enough for a bath; and one for a room to live in. */
const CLOSET = 1.45
const ROOM = 2.3
/** Steps in which places for the stairs are tried, and for what begins at the front door. */
const STEP = 1.2
const FINE = 0.8

/** What the middle of a storey can be: only for walking, or a room as well. */
export type Hub = 'hall' | 'living' | 'kitchen'

/** A way to divide a storey, as far as that is up to the stairs and the front door. */
export interface Frame {
  hub: Rect
  is: Hub
  /** Along the sides of the hub, where one can walk to a door: lines, as rectangles without a width. */
  open: Rect[]
  blocks: Rect[]
  /** There are stairs in the hub. */
  hasStairs: boolean
  /** Each block is a flat. */
  areFlats?: boolean
  /** One comes into the house right in the hub, or this storey has no door to the street. */
  isAtDoor: boolean
  /** How bad it looks before anybody asks what the rooms are for. */
  cost: number
}
export interface Stairs {
  position: P2
  rotation: number
  size: [number, number]
  /** Going up around to the right. */
  isMirrored: boolean
}
/** One place for the stairs with what can be around them, storey by storey; without a frame one stays one room. */
export interface Place {
  stairs: Stairs
  /** What is wrong with the stairs themselves: they stand before windows. */
  cost: number
  storeys: Frame[][]
}
export interface Storey {
  shell: Shell
  /** Under a roof that leaves little room: it is only reached, and stays one room. */
  high?: (p: P2) => number
  /** Only the way up to those above, beside a shop: it stays one hall. */
  isWay?: true
  /** The stairs may stand in the living room. */
  isOpen?: boolean
  /** So large that there is more than one flat around the landing. */
  areFlats?: boolean
}

/** The nearest place in one direction for a wall between two sides. */
export function snapped(shell: Shell, edges: readonly Edge[], at: number, way: 1 | -1, most = 1.3): number | undefined {
  for (let by = 0; by <= most; by += 0.05) {
    const there = at + by * way
    if (edges.every((edge) => isFree(shell, edge, there))) return there
  }
  return undefined
}

const sizeOf = ([w, s, e, n]: Rect) => (e - w) * (n - s)
const isAt = (a: number, b: number) => Math.abs(a - b) < 0.01

/** How much of a wall a room shares with where one can walk. */
export function doorway(part: Rect, open: readonly Rect[]): number {
  let most = 0
  for (const [w, s, e, n] of open) {
    const isUpright = e - w < 0.001
    if (isUpright ? !isAt(part[0], w) && !isAt(part[2], w) : !isAt(part[1], s) && !isAt(part[3], s)) continue
    const long = isUpright ? Math.min(part[3], n) - Math.max(part[1], s) : Math.min(part[2], e) - Math.max(part[0], w)
    if (long > most) most = long
  }
  return most
}

/** Whether a line goes along all of another one, nearly. */
const isAlong = (a: Rect, b: Rect) => a[0] < b[0] + 0.1 && a[1] < b[1] + 0.1 && a[2] > b[2] - 0.1 && a[3] > b[3] - 0.1

/** Where one walks along the sides of a hall with stairs in it, which begin at their south side. */
function openIn([w, s, e, n]: Rect, stairs: Rect | undefined): Rect[] {
  const all = (low: number, high: number): Rect[] => [
    [w, s, w, low],
    [w, s, e, s],
    [e, s, e, high],
  ]
  if (!stairs) return [...all(n, n), [w, n, e, n]]
  const [left, right] = [stairs[0] - w > BESIDE, e - stairs[2] > BESIDE]
  const front = stairs[1] - 0.1
  const open = all(left ? n : front, right ? n : front)
  // Behind them, or only as far as they don't stand at that wall.
  if (n - stairs[3] > BESIDE) return left || right ? [...open, [w, n, e, n]] : open
  if (left) open.push([w, n, stairs[0], n])
  if (right) open.push([stairs[2], n, e, n])
  return open
}

/** Whether the walls around a part end where walls may. */
function isEndFree(part: Rect, shell: Shell): boolean {
  for (const edge of EDGES) {
    if (!isAt(part[edge], shell.rect[edge])) continue
    const [from, to] = spanOf(shell.rect, edge)
    for (const at of spanOf(part, edge)) if (!isAt(at, from) && !isAt(at, to) && !isFree(shell, edge, at)) return false
  }
  return true
}

/** The four sides of a hall with rooms beyond them; each corner of the storey goes to one of the two beside it. */
function* around(hall: Rect, rect: Rect): Generator<Rect[]> {
  const has = EDGES.map((edge) => Math.abs(hall[edge] - rect[edge]) > 0.01)
  const corners = [[0, 1], [2, 1], [2, 3], [0, 3]] as const // prettier-ignore
  const open = corners.flatMap(([a, b], i) => (has[a] && has[b] ? [i] : []))
  for (let bits = 0; bits < 1 << open.length; bits++) {
    /** Whether the side to the west or the east has the corner. */
    const hasIt = corners.map(([a], i) => (open.includes(i) ? (bits & (1 << open.indexOf(i))) > 0 : has[a]!))
    const parts: Rect[] = []
    if (has[0]) parts.push([rect[0], hasIt[0] ? rect[1] : hall[1], hall[0], hasIt[3] ? rect[3] : hall[3]])
    if (has[2]) parts.push([hall[2], hasIt[1] ? rect[1] : hall[1], rect[2], hasIt[2] ? rect[3] : hall[3]])
    if (has[1]) parts.push([hasIt[0] ? hall[0] : rect[0], rect[1], hasIt[1] ? hall[2] : rect[2], hall[1]])
    if (has[3]) parts.push([hasIt[3] ? hall[0] : rect[0], hall[3], hasIt[2] ? hall[2] : rect[2], rect[3]])
    yield parts
  }
}

/** Square metres a room has, more or less: a block of that is one, of twice that two. */
const EACH = 14
/** Metres from the hall to the wall: what is deeper gets dark, or its rooms long. */
const DEEP = 4.9

/** Whether part of a storey has a window. */
const isLitIn = (part: Rect, { rect, holes }: Shell): boolean =>
  holes.some(
    ({ edge, from, to, kind, isGlass }) =>
      (kind === 'window' || kind === 'bay' || isGlass) &&
      isAt(part[edge], rect[edge]) &&
      Math.min(to, part[edge % 2 ? 2 : 3]!) - Math.max(from, part[edge % 2 ? 0 : 1]!) > 0.3,
  )

/** What is wrong with a block, whatever its rooms are. */
function blockCost(part: Rect, shell: Shell, open: readonly Rect[]): number {
  const [wide, deep] = [part[2] - part[0], part[3] - part[1]]
  const short = Math.min(wide, deep)
  if (short < CLOSET - 0.1) return Infinity
  const run = doorway(part, open)
  if (run < DOOR_WALL || !isEndFree(part, shell)) return Infinity
  const size = wide * deep
  const count = Math.min(3, Math.max(1, Math.round(size / EACH)))
  return (
    Math.max(0, short - DEEP) * 3 +
    (size > 9 ? Math.max(0, ROOM - short) * 8 : 0) +
    (isLitIn(part, shell) ? 0 : size > 9 ? 10 : 1) +
    Math.max(0, count - Math.floor(run / DOOR_WALL)) * 3 +
    Math.max(0, size - 45) * 0.2
  )
}

/** What is wrong with a block as a flat, with a door to the landing and rooms inside that nobody knows yet. */
function flatCost(part: Rect, shell: Shell, open: readonly Rect[]): number {
  const [wide, deep] = [part[2] - part[0], part[3] - part[1]]
  const [size, short] = [wide * deep, Math.min(wide, deep)]
  if (short < 4.2 || size < 30 || doorway(part, open) < DOOR_WALL || !isEndFree(part, shell)) return Infinity
  const outer = EDGES.filter((edge) => isAt(part[edge], shell.rect[edge])).length
  const ratio = Math.max(wide, deep) / short
  return (
    Math.max(0, 85 - size) * 0.3 +
    Math.max(0, size - 125) * 0.15 +
    Math.max(0, 6 - short) * 3 +
    Math.max(0, ratio - 2) * 8 +
    (outer < 2 ? 8 : 0)
  )
}

/** What it costs that one walks through a room and not through a hall, and that this room is dark. */
const THROUGH_ROOM = 8
const DARK = 30
const HALL_MOST = 30
const LANDING_MOST = 36
/** What it costs when one doesn't come into the house in the hall. */
const NOT_AT_DOOR = 16
/** When there is no way into the room beside this one. */
const CUT_OFF = 40
/** Square metres of a living room with the stairs in it. */
const LIVING_LEAST = 18
const LIVING_MOST = 46

/** Whether a part of a storey has more than so many metres of a hole in its walls. */
const hasHole = (part: Rect, { edge, from, to }: Hole, rect: Rect, enough: number) =>
  isAt(part[edge], rect[edge]) &&
  Math.min(to, part[edge % 2 ? 2 : 3]!) - Math.max(from, part[edge % 2 ? 0 : 1]!) > enough
/** A hub without its blocks. */
type Middle = Omit<Frame, 'blocks'>

/** What is wrong with a hub, whatever lies around it. None that leads to a door only past the stairs. */
function middleOf(hub: Rect, is: Hub, shell: Shell, stairs?: Rect, areFlats = false): Middle | undefined {
  const { rect, holes } = shell
  const open = openIn(hub, stairs)
  // A door nobody gets to past the stairs is worse than none.
  if (stairs)
    for (const { edge, from, to, kind } of holes) {
      if (kind !== 'door' || !isAt(hub[edge], rect[edge])) continue
      const line: Rect = edge % 2 ? [from, rect[edge], to, rect[edge]] : [rect[edge], from, rect[edge], to]
      const [low, high] = spanOf(hub, edge)
      if (Math.min(to, high) - Math.max(from, low) > 0.1 && !open.some((one) => isAlong(one, line))) return undefined
    }
  const ways = holes.filter(({ isWayIn }) => isWayIn)
  const missed = ways.filter((way) => !hasHole(hub, way, rect, Math.min(way.to - way.from, DOOR_WALL) - 0.02)).length
  const cost =
    (missed && (NOT_AT_DOOR * missed) / ways.length) +
    (is === 'hall'
      ? Math.max(0, sizeOf(hub) - (stairs ? 8 : 4)) * 0.8
      : isLitIn(hub, shell)
        ? THROUGH_ROOM
        : THROUGH_ROOM + DARK)
  return { hub, is, open, hasStairs: !!stairs, areFlats, isAtDoor: !ways.length || missed < ways.length, cost }
}

/** A hub with blocks around it, if nothing speaks against that. */
function frameOf(middle: Middle, parts: Rect[], shell: Shell): Frame | undefined {
  const { hub, open, areFlats } = middle
  let { cost } = middle
  for (const hole of shell.holes)
    if (hole.kind === 'room' && ![hub, ...parts].some((one) => hasHole(one, hole, shell.rect, DOOR_WALL + 0.2)))
      cost += CUT_OFF
  for (const part of parts) {
    cost += areFlats ? flatCost(part, shell, open) : blockCost(part, shell, open)
    if (cost === Infinity) return undefined
  }
  return { ...middle, blocks: parts, cost }
}

/** The best of them, but not the same twice: with a living room in the middle, with two blocks, with four. */
class Best {
  readonly #all = new Map<string, Frame>()
  #isAtDoor = false
  constructor(
    readonly shell: Shell,
    readonly most: number,
    readonly isAnywhere = false,
  ) {}
  /**
   * The ways to put blocks around it. A hub that is not where one comes in counts only as long as there is none that is, but with
   * `isAnywhere` as well.
   */
  look(middle: Middle | undefined): void {
    if (!middle || (this.#isAtDoor && !middle.isAtDoor && !this.isAnywhere)) return
    for (const parts of around(middle.hub, this.shell.rect)) {
      if (!parts.length) continue
      const frame = frameOf(middle, parts, this.shell)
      if (!frame) continue
      if (middle.isAtDoor && !this.#isAtDoor && !this.isAnywhere) this.#all.clear()
      this.#isAtDoor ||= middle.isAtDoor
      const key = keyOf(middle.is, parts)
      if (frame.cost < (this.#all.get(key)?.cost ?? Infinity)) this.#all.set(key, frame)
    }
  }
  get list(): Frame[] {
    return [...this.#all.values()].sort((a, b) => a.cost - b.cost).slice(0, this.most)
  }
}
/** Frames with the same key are alike: which blocks there are, and how the largest of them lies. */
const keyOf = (is: Hub, parts: readonly Rect[]) =>
  `${is} ${parts.map(([w, s, e, n]) => `${e - w > n - s ? 'x' : 'y'}${Math.round(((e - w) * (n - s)) / 22)}`).join(' ')}`

/** Where the sides of the hall may be, from the stairs outwards. */
function sidesOf(shell: Shell, stairs: Rect, landing: number): [number[], number[], number[], number[]] {
  const { rect, holes } = shell
  const pad = THIN / 2 + GAP
  const needed: Rect = [stairs[0] - pad, stairs[1] - landing - pad, stairs[2] + pad, stairs[3] + pad]
  const ways = holes.filter(({ isWayIn }) => isWayIn)
  return EDGES.map((edge) => {
    const out = edge < 2 ? -1 : 1
    const ends = edge % 2 ? ([0, 2] as const) : ([1, 3] as const)
    const wanted = [needed[edge]]
    // As far as a door to it, and to where one can go past the stairs.
    for (const way of ways)
      if (way.edge % 2 !== edge % 2)
        wanted.push(edge < 2 ? Math.min(needed[edge], way.from - 0.2) : Math.max(needed[edge], way.to + 0.2))
    // A little further, for doors to more rooms.
    wanted.push(needed[edge] + out * 1.15)
    const all = wanted.flatMap((at) => [ends, [ends[0]], [ends[1]]].map((some) => snapped(shell, some, at, out)))
    const good = all.filter((at) => at !== undefined && (rect[edge] - at) * out >= CLOSET) as number[]
    return [...new Set([...good.map(cm), rect[edge]])]
  }) as [number[], number[], number[], number[]]
}

/** Square metres stairs take of a hall. */
export const STAIRS_TAKE = 3.9

/** The ways to divide a storey around stairs that begin at their south side. */
function framesAround(
  { isOpen, areFlats }: Storey,
  shell: Shell,
  stairs: Rect,
  landing: number,
  isAnywhere: boolean,
): Frame[] {
  const best = new Best(shell, MOST_FRAMES, isAnywhere)
  const [wests, souths, easts, norths] = sidesOf(shell, stairs, landing)
  for (const w of wests)
    for (const e of easts)
      for (const s of souths)
        for (const n of norths) {
          const hub: Rect = [w, s, e, n]
          const size = sizeOf(hub)
          const is: Hub = size > LIVING_LEAST + STAIRS_TAKE && isOpen ? 'living' : 'hall'
          if (size > (areFlats ? LANDING_MOST : is === 'hall' ? HALL_MOST : LIVING_MOST) || !isEndFree(hub, shell))
            continue
          best.look(middleOf(hub, is, shell, stairs, areFlats))
        }
  return best.list
}

/** How many ways to divide a storey are handed on for one place of the stairs, and how many such places. */
const MOST_FRAMES = 5
const MOST_PLACES = 7

/** Whether stairs may stand there: before no door, with room to step on and off. */
function costOf({ rect, holes, depth }: Shell, stairs: Rect): number {
  const [w, s, e, n] = stairs
  const wanted: Rect = [w, s - LANDING, e, n]
  if (EDGES.some((edge) => (edge < 2 ? wanted[edge] - rect[edge] : rect[edge] - wanted[edge]) < depth[edge] - 0.001))
    return Infinity
  let cost = 0
  for (const { edge, from, to, kind } of holes) {
    if (kind === 'room') continue
    const off = Math.abs(stairs[edge] - rect[edge]) - depth[edge]
    const [low, high] = spanOf(stairs, edge)
    const covered = Math.min(high, to) - Math.max(low, from)
    if (kind === 'window') cost += off < 0.45 && covered > 0.1 ? 9 * Math.min(1, covered / (to - from)) : 0
    else if (off < BEFORE_DOOR && covered > -0.1) return Infinity
  }
  return cost
}

/** Metres from one step to the next, up and along. */
const RISE = 0.18
const TREAD = 0.24
/** As deep as stairs in two flights have to be to get so high. */
const deepFor = (rise: number): number => {
  const walked = (rise / RISE) * TREAD
  const half = STAIRS_WIDE / 2
  return cm(Math.min(3, Math.max(2.05, half + (walked - (Math.PI * half) / 2) / 2)))
}
/** So high it has to be where one steps off them. */
const HEADROOM = 1.9
/** When a storey can't be divided around stairs there. */
const UNDIVIDED = 30

/**
 * `storeys`: from the one with the door to the last one that is to be reached. The stairs go up in one place, one flight over
 * the other. The best places for them, none when they have no room. Those where
 * the front door leads right to them, if there are any; `isAnywhere`: the others as well.
 */
export function* placesOf(storeys: readonly Storey[], rise: number, isAnywhere = false): Steps<Place[]> {
  const size: [number, number] = [STAIRS_WIDE, deepFor(rise)]
  const landing = storeys.some(({ isWay }) => isWay) ? NARROW_LANDING : LANDING
  /** Where one is like another below it, that has been divided already. */
  const texts = storeys.map(({ shell, isOpen, areFlats }) => JSON.stringify([shell, isOpen, areFlats]))
  const alike = texts.map((text) => texts.indexOf(text))
  const found: (Place & { total: number; quarters: number })[] = []
  for (const quarters of [0, 1, 2, 3]) {
    const shells = storeys.map(({ shell }) => turnedShell(shell, quarters))
    const back = (4 - quarters) % 4
    // One can't walk around stairs that fill the way up: they begin on the side of the door.
    if (storeys.some(({ isWay }, i) => isWay && !shells[i]!.holes.some((one) => one.isWayIn && one.edge === 1)))
      continue
    for (const stairs of placesFor(shells, size)) {
      yield
      let cost = 0
      for (const shell of shells) cost += costOf(shell, stairs)
      if (cost === Infinity) continue
      const sides = [false, true].filter((isMirrored) =>
        storeys.every(({ high }, i) => {
          if (!high || !i) return true
          // They end at the left of where they began.
          const x = isMirrored ? stairs[2] - 0.45 : stairs[0] + 0.45
          return [0.1, -0.5].every((off) => high(turnedPoint([x, stairs[1] + off], back)) >= HEADROOM)
        }),
      )
      if (!sides.length) continue
      const made: Frame[][] = []
      let total = cost
      for (const [i, storey] of storeys.entries()) {
        const { high, isWay } = storey
        const frames =
          high || isWay ? [] : (made[alike[i]!] ?? framesAround(storey, shells[i]!, stairs, landing, isAnywhere))
        made.push(frames)
        total += high || isWay ? 0 : (frames[0]?.cost ?? UNDIVIDED)
      }
      const [w, s, e, n] = stairs
      const position = turnedPoint([(w + e) / 2, (s + n) / 2], back).map(cm) as P2
      found.push({
        ...{ quarters, cost, total },
        stairs: { position, rotation: back * 90, size, isMirrored: sides[0]! },
        storeys: made,
      })
    }
  }
  // Where the front door leads into another room than the stairs, all go through that: only when it can't be otherwise.
  const good = isAnywhere
    ? []
    : found.filter(({ storeys: all }) => storeys.every(({ high, isWay }, i) => high || isWay || all[i]![0]?.isAtDoor))
  // Not three times nearly the same place.
  const some: typeof found = []
  for (const one of (good.length ? good : found).sort((a, b) => a.total - b.total)) {
    const near = some.filter(
      ({
        stairs: {
          position: [x, y],
        },
      }) => {
        return Math.abs(x - one.stairs.position[0]) + Math.abs(y - one.stairs.position[1]) < 1.5
      },
    )
    if (near.length < 1) some.push(one)
    if (some.length === MOST_PLACES) break
  }
  return some.map(({ quarters, total: _, storeys: all, ...place }) => ({
    ...place,
    storeys: all.map((frames) => frames.map((frame) => turnedFrame(frame, (4 - quarters) % 4))),
  }))
}

function turnedFrame(frame: Frame, quarters: number): Frame {
  const turned = (rect: Rect) => turnedRect(rect, quarters).map(mm) as Rect
  return { ...frame, hub: turned(frame.hub), open: frame.open.map(turned), blocks: frame.blocks.map(turned) }
}

/** Along the walls, and so far from them that a room fits between. */
function placesFor(shells: readonly Shell[], [wide, deep]: [number, number]): Rect[] {
  const most = (edge: Edge) => {
    const all = shells.map(({ rect, depth }) => rect[edge] + (edge < 2 ? 1 : -1) * (depth[edge] + GAP))
    return edge < 2 ? Math.max(...all) : Math.min(...all)
  }
  const [w, s, e, n] = EDGES.map(most) as Rect
  const between = (from: number, to: number, room: number, first: number) => {
    const all: number[] = []
    for (let at = from + room; at <= to - room; at += STEP) all.push(at)
    return [...new Set([first, ...all].map(cm))]
  }
  const xs = [...between(w, e - wide, ROOM, w), e - wide]
  const ys = between(s + LANDING, n - deep, CLOSET, n - deep)
  return xs.flatMap((x) => ys.map((y): Rect => [x, y, x + wide, y + deep]))
}

// ---------------------------------------------------------------- without stairs

/** How large the room may be that one comes into, and how wide a hall. */
const COME_INTO: Record<Hub, readonly [number, number]> = { hall: [2.5, 16], living: [14, 46], kitchen: [12, 28] }
const HALL_WIDE = [1.35, 2.7] as const

/** The ways to divide a storey without stairs, from the front door on; that is in one of its sides. */
export function framesFrom(shell: Shell, most: number): Frame[] {
  const way = shell.holes.find(({ isWayIn }) => isWayIn) ?? shell.holes.find(({ kind }) => kind === 'door')
  // The door in the south.
  const quarters = way ? (5 - way.edge) % 4 : 0
  const turned = turnedShell(shell, quarters)
  const { rect } = turned
  const [from, to] = (() => {
    const door = way && turned.holes[shell.holes.indexOf(way)]
    const middle = (rect[0] + rect[2]) / 2
    return door ? [door.from, door.to] : [middle - 0.5, middle + 0.5]
  })()
  const best = new Best(turned, most)
  /** A side at the wall, or at a place further in where a wall may end. */
  const places = (edge: Edge, first: number, ends: readonly Edge[]) => {
    const out = edge < 2 ? -1 : 1
    const all: number[] = []
    for (let at = first; (rect[edge] - at) * out >= CLOSET; at += FINE * out) {
      const there = snapped(turned, ends, at, out as 1 | -1, FINE)
      if (there !== undefined && (rect[edge] - there) * out >= CLOSET) all.push(cm(there))
    }
    return all
  }
  /** How far a hub goes into the storey: a wall of it that reaches a side of the storey has to end beside a window there. */
  const depths = ([[], [0], [2], [0, 2]] as const).map((ends) => [
    ...(ends.length ? [] : [cm(rect[1] + 1.45)]),
    ...places(3, rect[1] + 1.8, ends),
  ])
  const depthsFor = (w: number, e: number) => {
    const at = Number(w === rect[0]) + 2 * Number(e === rect[2])
    return new Set([rect[3], ...depths.flatMap((all, i) => ((i & at) === at ? all : []))])
  }
  for (const w of new Set([rect[0], ...places(0, from - 0.2, [1])]))
    for (const e of new Set([rect[2], ...places(2, to + 0.2, [1])])) {
      // Every hub has depth >= 1.45 m and area <= 46 m², so wider than 35 m can never fit.
      if (e - w > 35) continue
      for (const n of depthsFor(w, e)) {
        const hub: Rect = [w, rect[1], e, n]
        const [wide, deep, size] = [e - w, n - rect[1], sizeOf(hub)]
        if (deep > 35 || !isEndFree(hub, turned)) continue
        for (const is of ['hall', 'living', 'kitchen'] as const) {
          const [low, high] = COME_INTO[is]
          if (size < low || size > high) continue
          // A hall goes into the storey, or along the wall with the door.
          if (
            is === 'hall'
              ? wide < HALL_WIDE[0] || Math.min(wide, deep) > HALL_WIDE[1]
              : Math.max(wide / deep, deep / wide) > 2.1
          )
            continue
          if (is !== 'hall' && Math.min(wide, deep) < 2.8) continue
          best.look(middleOf(hub, is, turned))
        }
      }
    }
  return best.list.map((frame) => turnedFrame(frame, (4 - quarters) % 4))
}
