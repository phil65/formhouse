/**
 * Which room goes where on a storey: the blocks around a hall are divided so that the rooms somebody wants have their size, a window
 * and a door. Each block is cut in all ways that make sense, each way tried for all rooms, and of those the best are taken that go together.
 */
import type { Rect } from '../../house/schema.js'
import { cm } from '../dice.js'
import { besideWorth, hallCost, type Lie, NEVER, roomCost, type Sizes, wayCost } from '../homes/judge.js'
import type { KindName } from '../homes/kinds.js'
import { doorway, type Frame, snapped, STAIRS_TAKE } from './frames.js'
import type { Edge, Shell } from './shell.js'
import { DOOR_WALL, THIN } from './walls.js'

/** A room somebody would like to have on this storey. */
export interface Want extends Sizes {
  kind: KindName
  /** What it costs when there is none. */
  miss: number
  /** What it costs that there is one. */
  price?: number
  /** Only from a bedroom, and not from the hall. */
  isOwn?: true
}
/** A room of a storey that is there as it is, beside the one that is divided. */
export interface Fixed {
  lie: Lie
  /** Where it shares a wall with the storey: lines, as rectangles without a width. */
  lines: Rect[]
}

export interface Placed {
  /** None: a hall. */
  kind?: KindName
  rect: Rect
  /** Which flat it belongs to, where a storey has several. */
  flat?: number
  /** The room one comes from, by its place in the list; without it from the hall. */
  by?: number
}
export interface Filled {
  cost: number
  /** None: it stays one room, and `kind` is what that is. */
  frame?: Frame
  kind?: KindName
  /** What the room in the middle is, when that is no hall. */
  hub?: KindName
  rooms: Placed[]
  /** What the rooms beside it are, in their order. */
  fixed: KindName[]
}

/** One way to use a block for some of the rooms: which ones, as bits, and where each is. */
interface Use {
  mask: number
  cost: number
  cut: Cut
  /** For each part of the block the place in the list of what is wanted. */
  wants: number[]
}
/** A block in up to four parts. */
interface Cut {
  parts: Part[]
  /** Which of them share enough wall for a door. */
  joins: boolean[][]
}
interface Part {
  rect: Rect
  isAtHub: boolean
  /** What it costs that it is each of the rooms that are wanted, and the least of that. */
  costs: number[]
  least: number
}

/** Metres: no room is less wide, walls included, and none to live in. */
const SLIM = 1.12
const ROOM = 2.2
/** Square metres of a closet and of a bath, for which a block is cut near its end. */
const SMALL = [2.8, 5.6]
const SHARES = [0.36, 0.5, 0.64]
/** From so many square metres on a block may be four rooms. */
const FOR_FOUR = 30
/** So much worse than the best way to use a block one still may be: what the others need counts, too. */
const HOPELESS = 24

export class Filler {
  readonly #uses = new Map<string, Use[]>()

  /** `side`: where the kitchen has to lie. */
  constructor(
    readonly shell: Shell,
    readonly wants: readonly Want[],
    readonly side?: Edge,
  ) {}

  /** What there is to say of a part of the storey. */
  lie([w, s, e, n]: Rect): Lie {
    const { rect, depth, holes } = this.shell
    const at = [isAt(w, rect[0]), isAt(s, rect[1]), isAt(e, rect[2]), isAt(n, rect[3])]
    const off = (edge: Edge) => (at[edge] ? depth[edge] : THIN / 2)
    const [wide, deep] = [e - w - off(0) - off(2), n - s - off(1) - off(3)]
    let [isLit, isEntry, hasDoor] = [false, false, false]
    for (const { edge, from, to, kind, isWayIn, isGlass } of holes) {
      if (!at[edge]) continue
      const covered = edge % 2 ? Math.min(e, to) - Math.max(w, from) : Math.min(n, to) - Math.max(s, from)
      if (covered <= Math.min(0.3, to - from - 0.01)) continue
      if (kind === 'window' || kind === 'bay' || isGlass) isLit = true
      if (isWayIn) isEntry = true
      else if (kind === 'door' && !isGlass) hasDoor = true
    }
    const [short, long] = [Math.min(wide, deep), Math.max(wide, deep)]
    return { size: wide * deep, short, long, isLit, isEntry, hasDoor, isFront: at[1]!, isBack: at[3]! }
  }

  #isAtSide(rect: Rect, side: Edge): boolean {
    const all = this.shell.rect
    const middle = ([w, s, e, n]: Rect) => (side % 2 ? s + n : w + e) / 2
    return isAt(rect[side], all[side]) && (middle(rect) - middle(all)) * (side < 2 ? -1 : 1) > 0.25
  }

  #costOf(want: Want, rect: Rect, lie: Lie): number {
    const isElsewhere = want.kind === 'kitchen' && this.side !== undefined && !this.#isAtSide(rect, this.side)
    return roomCost(want.kind, lie, want) + (want.price ?? 0) + (isElsewhere ? ELSEWHERE : 0)
  }

  #partOf(rect: Rect, open: readonly Rect[]): Part {
    const lie = this.lie(rect)
    const costs = this.wants.map((want) => this.#costOf(want, rect, lie))
    return { rect, isAtHub: doorway(rect, open) >= DOOR_WALL, costs, least: Math.min(...costs) }
  }

  /** What it costs to get into each part when they are these rooms, and through which other part. */
  #ways({ parts, joins }: Cut, wants: readonly number[], hub: KindName | 'hall', by?: (number | undefined)[]): number {
    let cost = 0
    for (let k = 0; k < parts.length; k++) {
      const { kind, isOwn } = this.wants[wants[k]!]!
      let best = parts[k]!.isAtHub ? wayCost(kind, hub) + (isOwn ? 2 : 0) : NO_DOOR
      for (let m = 0; m < parts.length; m++) {
        if (m === k || !parts[m]!.isAtHub || !joins[k]![m]) continue
        const near = this.wants[wants[m]!]!.kind
        const way = wayCost(kind, near) + (kind === 'bath' && near === 'bedroom' && !isOwn ? NOT_FOR_ALL : 0)
        if (way >= best - 0.01) continue
        best = way
        if (by) by[k] = m
      }
      cost += best
    }
    return cost
  }

  /** The best use of a block for each group of rooms that goes in there somehow, the best of all first. */
  #usesOf(block: Rect, open: readonly Rect[], hub: KindName | 'hall'): Use[] {
    const lines = open.filter((line) => doorway(block, [line]) > 0)
    const key = [hub, block, ...lines].join(' ')
    const known = this.#uses.get(key)
    if (known) return known
    const best = new Map<number, Use>()
    const { wants } = this
    /** What is worse than that beside the best one is no use. */
    let bound = Infinity
    // What costs least at best comes first, then most of the others need no closer look.
    const leastOf = (parts: readonly Part[], from = 0) => {
      let sum = 0
      for (let k = from; k < parts.length; k++) sum += parts[k]!.least
      return sum
    }
    const cuts = this.#cutsOf(block, lines).map((parts) => ({ parts, at: leastOf(parts) }))
    for (const { parts, at } of cuts.sort((a, b) => a.at - b.at)) {
      if (at > bound) break
      /** What the parts from here on cost at least. */
      const rest = parts.map((_, k) => leastOf(parts, k + 1))
      const cut: Cut = {
        parts,
        joins: parts.map((a) => parts.map((b) => a !== b && sharedBy(a.rect, b.rect) >= DOOR_WALL)),
      }
      const chosen: number[] = []
      const choose = (mask: number, cost: number) => {
        const k = chosen.length
        if (k === parts.length) {
          const old = best.get(mask)
          if (old && old.cost <= cost) return
          const all = cost + this.#ways(cut, chosen, hub)
          if (all < bound && (!old || all < old.cost)) best.set(mask, { mask, cost: all, cut, wants: [...chosen] })
          bound = Math.min(bound, all + HOPELESS)
          return
        }
        const { costs } = parts[k]!
        for (let i = 0; i < wants.length; i++) {
          if (mask & (1 << i) || cost + costs[i]! + rest[k]! >= bound) continue
          chosen.push(i)
          choose(mask | (1 << i), cost + costs[i]!)
          chosen.pop()
        }
      }
      choose(0, 0)
    }
    const uses = [...best.values()].sort((a, b) => a.cost - b.cost)
    const list = uses.filter(({ cost }) => cost < bound)
    this.#uses.set(key, list)
    return list
  }

  /** Ways to divide a block: as one room, in two, and one of the two or both once more. */
  #cutsOf(block: Rect, open: readonly Rect[]): Part[][] {
    const known = new Map<number, Part>()
    const partOf = (rect: Rect) => {
      const key = keyOf(rect)
      let part = known.get(key)
      if (!part) known.set(key, (part = this.#partOf(rect, open)))
      return part
    }
    const cuts: Part[][] = [[partOf(block)]]
    const long: 0 | 1 = block[2] - block[0] >= block[3] - block[1] ? 0 : 1
    const size = (block[2] - block[0]) * (block[3] - block[1])
    const seen = new Set<number>()
    const add = (rects: Rect[]) => {
      let key = 0
      for (const rect of rects) key += keyOf(rect)
      if (seen.has(key)) return
      seen.add(key)
      cuts.push(rects.map(partOf))
    }
    for (const axis of [long, 1 - long] as (0 | 1)[])
      for (const two of this.#halved(block, axis, SHARES)) {
        add(two)
        for (const k of [0, 1] as const) {
          const [part, other] = [two[k], two[1 - k]!]
          for (const across of [0, 1] as const)
            for (const more of this.#halved(part, across, [0.5])) {
              add([other, ...more])
              if (size < FOR_FOUR || k || axis !== long) continue
              for (const beyond of [0, 1] as const)
                for (const last of this.#halved(other, beyond, [0.5])) add([...more, ...last])
            }
        }
      }
    return cuts
  }

  /** Cut in two across an axis: for a small room at one end or the other, and in these shares. */
  #halved(rect: Rect, axis: 0 | 1, shares: readonly number[]): [Rect, Rect][] {
    const [from, to] = [rect[axis], rect[axis + 2]!]
    const deep = rect[3 - axis]! - rect[1 - axis]! - 0.2
    const span = to - from
    if (span < SLIM * 2 || deep < SLIM - 0.2) return []
    const wanted: number[] = []
    for (const size of SMALL) {
      const wide = Math.max(SLIM, size / deep + 0.15)
      if (span - wide >= SLIM) wanted.push(from + wide, to - wide)
    }
    for (const share of shares) if (span * Math.min(share, 1 - share) >= ROOM) wanted.push(from + span * share)
    const ends = (axis ? ([0, 2] as const) : ([1, 3] as const)).filter((edge) =>
      isAt(rect[edge], this.shell.rect[edge]),
    )
    const found: number[] = []
    for (const at of wanted) {
      const [up, down] = [snapped(this.shell, ends, at, 1), snapped(this.shell, ends, at, -1)]
      const near = down === undefined || (up !== undefined && up - at <= at - down) ? up : down
      if (near === undefined || near - from < SLIM || to - near < SLIM) continue
      if (!found.some((one) => Math.abs(one - near) < 0.25)) found.push(cm(near))
    }
    return found.map((place) => {
      const [low, high]: [Rect, Rect] = [[...rect], [...rect]]
      low[axis + 2] = place
      high[axis] = place
      return [low, high]
    })
  }

  /** What the rooms cost that nobody gets. */
  #missing(mask: number): number {
    let cost = 0
    for (let i = 0; i < this.wants.length; i++) if (!(mask & (1 << i))) cost += this.wants[i]!.miss
    return cost
  }

  /** The best way to use this frame, if that costs less than `most`; `fixed`: the rooms beside it, which stay as they are. */
  filled(frame: Frame, fixed: readonly Fixed[], most = Infinity): Filled | undefined {
    const { wants } = this
    // The room in the middle is one of those that are wanted.
    const start = frame.is === 'hall' ? -1 : wants.findIndex(({ kind }) => kind === frame.is)
    if (start < 0 && frame.is !== 'hall') return undefined
    const hub: KindName | 'hall' = start < 0 ? 'hall' : wants[start]!.kind
    let first = frame.cost * FRAME
    if (start < 0) first += hallCost(this.lie(frame.hub).size - (frame.hasStairs ? STAIRS_TAKE : 0))
    else {
      const lie = this.lie(frame.hub)
      first += this.#costOf(wants[start]!, frame.hub, { ...lie, size: lie.size - (frame.hasStairs ? STAIRS_TAKE : 0) })
    }
    const uses: Use[][] = []
    let least = first
    for (const block of frame.blocks) {
      if (least >= most) return undefined
      const list = this.#usesOf(block, frame.open, hub)
      least += list[0]?.cost ?? Infinity
      uses.push(list)
    }
    if (least >= most) return undefined

    let states = new Map([[start < 0 ? 0 : 1 << start, { cost: first, uses: [] as Use[], fixed: [] as number[] }]])
    for (const list of uses) {
      const next: typeof states = new Map()
      for (const [mask, { cost: before, uses: all }] of states)
        for (const use of list) {
          const cost = before + use.cost
          if (cost >= most) break
          if (mask & use.mask) continue
          const both = mask | use.mask
          const old = next.get(both)
          if (!old || cost < old.cost) next.set(both, { cost, uses: [...all, use], fixed: [] })
        }
      states = next
    }
    let best: { cost: number; uses: Use[]; fixed: number[] } | undefined
    /** Which rooms, and whether the hall, lie at a line. */
    const nearIn = ({ uses: all }: { uses: Use[] }, lines: readonly Rect[]): (KindName | 'hall')[] => [
      ...(frame.open.some((line) => lines.some((one) => alongside(line, one) >= DOOR_WALL)) ? [hub] : []),
      ...all.flatMap(({ cut, wants: list }) =>
        cut.parts.flatMap(({ rect }, k) => (doorway(rect, lines) >= DOOR_WALL ? [wants[list[k]!]!.kind] : [])),
      ),
    ]
    for (const [mask, state] of this.#withFixed(states, fixed, nearIn)) {
      const cost = state.cost + this.#missing(mask)
      if (cost < (best?.cost ?? most)) best = { ...state, cost }
    }
    if (!best) return undefined
    const rooms: (Placed & { kind: KindName })[] = []
    for (const { cut, wants: list } of best.uses) {
      const before = rooms.length
      const by: (number | undefined)[] = []
      this.#ways(cut, list, hub, by)
      for (const [k, { rect }] of cut.parts.entries())
        rooms.push({ kind: wants[list[k]!]!.kind, rect, ...(by[k] !== undefined && { by: before + by[k] }) })
    }
    const middle = start < 0 ? [] : [{ kind: wants[start]!.kind, rect: frame.hub }]
    return {
      ...{ frame, rooms },
      cost: best.cost + apart([...rooms, ...middle]),
      ...(middle[0] && { hub: middle[0].kind }),
      fixed: best.fixed.map((want) => wants[want]!.kind),
    }
  }

  /** One storey that stays one room: which one of them. */
  whole(rect: Rect, fixed: readonly Fixed[]): Filled {
    const lie = this.lie(rect)
    const states = new Map(this.wants.map((want, i) => [1 << i, { cost: this.#costOf(want, rect, lie), fixed: [i] }]))
    let best = { cost: Infinity, fixed: [0] }
    for (const [mask, state] of this.#withFixed(states, fixed)) {
      const cost = state.cost + this.#missing(mask)
      if (cost < best.cost) best = { cost, fixed: state.fixed }
    }
    const [kind, ...others] = best.fixed.map((want) => this.wants[want]!.kind)
    return { cost: best.cost, kind: kind!, rooms: [], fixed: others }
  }

  /** Each of these rooms becomes one of those that are still wanted. */
  #withFixed<S extends { cost: number; fixed: number[] }>(
    given: Map<number, S>,
    fixed: readonly Fixed[],
    nearIn?: (state: S, lines: readonly Rect[]) => (KindName | 'hall')[],
  ): Map<number, S> {
    let states = given
    for (const { lie, lines } of fixed) {
      const next = new Map<number, S>()
      const costs = this.wants.map((want) => roomCost(want.kind, lie, want))
      for (const [mask, state] of states) {
        const near = lie.isEntry || !nearIn ? undefined : nearIn(state, lines)
        for (const [i, more] of costs.entries()) {
          const all = mask | (1 << i)
          if (all === mask) continue
          const way = near ? Math.min(NO_DOOR, ...near.map((one) => wayCost(this.wants[i]!.kind, one))) : 0
          const cost = state.cost + more + way
          const old = next.get(all)
          if (!old || cost < old.cost) next.set(all, { ...state, cost, fixed: [...state.fixed, i] })
        }
      }
      states = next
    }
    return states
  }
}

const isAt = (a: number, b: number) => Math.abs(a - b) < 0.01

/** A number for a rectangle, another one for each. */
function keyOf(rect: Rect): number {
  let key = 17
  for (const side of rect) {
    key = Math.imul(key ^ Math.round(side * 100), 0x9e3779b1)
    key ^= key >>> 15
  }
  return key
}

/** What it costs that rooms lie apart that belong together. */
function apart(rooms: readonly (Placed & { kind: KindName })[]): number {
  let cost = 0
  for (const [i, a] of rooms.entries())
    for (const b of rooms.slice(i + 1)) {
      const worth = besideWorth(a.kind, b.kind)
      if (worth && sharedBy(a.rect, b.rect) < DOOR_WALL) cost += worth
    }
  return cost
}

/** How much the looks of a frame count beside what its rooms are like. */
const FRAME = 0.35
const NO_DOOR = NEVER + 10
/** The only bath of a home behind a bedroom. */
const NOT_FOR_ALL = 7
/** A kitchen at another side than somebody wants. */
const ELSEWHERE = 45

/** Metres that two lines go side by side. */
function alongside(a: Rect, b: Rect): number {
  const [across, along] = [Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])]
  return Math.min(across, along) > -0.1 ? Math.max(across, along) : 0
}

/** Metres of wall between two rooms. */
export function sharedBy(a: Rect, b: Rect): number {
  const across = Math.min(a[2], b[2]) - Math.max(a[0], b[0])
  const along = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (Math.abs(a[0] - b[2]) < 0.01 || Math.abs(a[2] - b[0]) < 0.01) return along
  if (Math.abs(a[1] - b[3]) < 0.01 || Math.abs(a[3] - b[1]) < 0.01) return across
  return 0
}
