/** Compare divisions cheaply. Only the finalists need walls, furniture programs or a walk on a grid. */
import type { Rect } from '../../house/schema.js'
import { chance, cm } from '../dice.js'
import type { KindName } from '../homes/kinds.js'
import { BATH, DINING, KITCHEN, LIVING, STUDY } from '../insides/purpose.js'
import { type Bay, type Border, HALL, type Layout, layoutOf, outside } from './borders.js'
import { divideFloor, shellOf, type Shell } from './divide.js'
import { type Brief, type Need, needsLight } from './wishes.js'

export interface Arrangement {
  layout: Layout
  order: Need[]
  doors: Border[]
  cost: number
  /** Single-floor portion of compiled adjacency priors, swapped out for the house-wide term in `compare`. */
  priorAdj?: number
}
export interface Choice {
  shell: Shell
  floors: Arrangement[]
  cost: number
}

export function atSide({ box: [x, y, u, v], faces }: Bay, shell: Shell, side: number) {
  const off = (side % 2 ? x + u - shell.width : y + v - shell.depth) * (side === 0 || side === 3 ? -1 : 1)
  return faces.includes(side) && off > 0.4
}

const distance = (a: Rect, b: Rect) => (Math.abs(a[0] + a[2] - b[0] - b[2]) + Math.abs(a[1] + a[3] - b[1] - b[3])) / 2
export const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))

interface RoomParts {
  sizes: number
  shape: number
  light: number
  ways: number
  dark: boolean
  narrow: boolean
}

function roomParts(brief: Brief, shell: Shell, n: Need, bay: Bay, hasHallDoor = bay.hall !== undefined): RoomParts {
  const { size, across, deep, faces } = bay
  const { purpose: p, low, high, target, wide } = n
  const short = Math.min(across, deep)
  const long = Math.max(across, deep) / short
  const narrow = short < 1.32
  const dark = !faces.length && needsLight(n.id)
  const missing = Math.max(low - size, size - high, 0) / target
  let sizes = 3 * ((size - target) / target) ** 2 + (brief.wishes.sizes?.[n.id] ? 2200 : 50) * missing ** 2
  if (missing > 0.0001 && brief.wishes.sizes?.[n.id]) sizes += 35
  if (size < low - 0.01) sizes += 5
  let shape = 12 * Math.max(0, wide - short) ** 2 + 15 * Math.max(0, long - 1.6) ** 2
  if (long > 2) shape += 12
  const ways = !hasHallDoor && !n.day ? (n.sleeps || p === BATH ? 6 : 2) : 0
  let light = 0
  if (n.sleeps && faces.includes(0)) light += 1.3
  if (p === STUDY && faces.includes(0)) light -= 0.6
  if (p === KITCHEN && brief.kitchen !== undefined && !atSide(bay, shell, brief.kitchen)) light += 90
  if (p === LIVING || p === DINING) {
    if (!faces.includes(brief.garden)) light += p === LIVING ? (brief.wishes.garden ? 18 : 4) : 1
    if (!faces.includes(brief.sun)) light += brief.wishes.sun ? 5 : 1
  }
  const priors = brief.wishes.priors
  if (priors) {
    const kind = p.id as KindName
    const emphasis = priors.sizeEmphasis?.[kind]
    if (emphasis !== undefined && emphasis !== 1 && !brief.wishes.sizes?.[n.id]) {
      const clamped = Math.max(0.6, Math.min(1.5, emphasis))
      const aimed = target * clamped
      if (clamped > 1 && size < aimed) sizes += (clamped - 1) * 8 * ((aimed - size) / target) ** 2
      else if (clamped < 1 && size > aimed) sizes += (1 - clamped) * 8 * ((size - aimed) / target) ** 2
    }
    for (const pref of priors.orientation ?? []) {
      if (pref.kind !== kind || !pref.weight) continue
      const targetSide = pref.side === 'garden' ? brief.garden : pref.side === 'sun' ? brief.sun : 0
      const delta = (Math.abs(pref.weight) / 100) * 12
      if (pref.weight > 0 && !faces.includes(targetSide)) light += delta
      else if (pref.weight < 0 && faces.includes(targetSide)) light += delta
    }
  }
  return { sizes, shape, light, ways, dark, narrow }
}

interface FloorScore {
  sizes: number
  shape: number
  light: number
  ways: number
  neighbours: number
  priorAdj: number
  stack: number
  dark: string[]
  narrow: string[]
}

function floorParts(
  brief: Brief,
  shell: Shell,
  layout: Layout,
  order: Need[],
  doors: readonly Border[],
  below?: { layout: Layout; order: Need[] },
  includePairs = true,
  useDoorsForHall = false,
): FloorScore {
  const open = shell.type === 'open'
  const { bays, links } = layout
  let sizes = 0,
    shape = 0,
    light = 0,
    ways = 0,
    neighbours = 0,
    priorAdj = 0,
    stack = 0
  const dark: string[] = []
  const narrow: string[] = []
  for (const [i, n] of order.entries()) {
    const bay = bays[i]!
    const hasHallDoor = useDoorsForHall
      ? doors.some((s) => (s.before === i && s.after === HALL) || (s.after === i && s.before === HALL))
      : bay.hall !== undefined
    const part = roomParts(brief, shell, n, bay, hasHallDoor)
    sizes += part.sizes
    shape += part.shape
    light += part.light
    ways += part.ways
    if (part.narrow) narrow.push(n.id)
    if (part.dark) dark.push(n.id)
    if (open && n.purpose === LIVING)
      ways -= bay.hall ? links.filter((s) => s.before === i || s.after === i).length * 2 : 0
    if (n.sleeps) {
      let nearest = Infinity
      for (const [j, m] of order.entries())
        if (m.purpose === BATH) nearest = Math.min(nearest, distance(bay.box, bays[j]!.box))
      if (nearest < Infinity) ways += nearest * 0.45 + 3 * Math.max(0, nearest - 8)
    }
    if (n.wet && below) {
      let common = 0
      for (const [j, m] of below.order.entries())
        if (m.wet) common = Math.max(common, overlap(bay.box, below.layout.bays[j]!.box))
      stack -= Math.min(5, common) * 1.3
    }
  }
  if (includePairs) {
    const adjacent = (a: number, b: number) => links.some((s) => joins(s, a, b))
    const kitchen = order.findIndex((n) => n.purpose === KITCHEN)
    const dining = order.findIndex((n) => n.purpose === DINING)
    if (kitchen >= 0 && dining >= 0 && !adjacent(kitchen, dining)) neighbours += 18
    for (const key of ['near', 'away'] as const)
      for (const [a, b] of brief.wishes[key] ?? []) {
        const i = order.findIndex((n) => n.id === a),
          j = order.findIndex((n) => n.id === b)
        if (i >= 0 && j >= 0 && (key === 'near' ? !adjacent(i, j) : layout.borders.some((s) => joins(s, i, j))))
          neighbours += 65
      }
    for (const {
      pair: [ka, kb],
      weight,
    } of brief.wishes.priors?.adjacency ?? []) {
      if (!weight) continue
      const as = order.flatMap((n, i) => (n.purpose.id === ka ? [i] : []))
      const bs = order.flatMap((n, i) => (n.purpose.id === kb ? [i] : []))
      if (!as.length || !bs.length) continue
      const penalty = (Math.abs(weight) / 100) * 30
      if (weight > 0) {
        if (!as.some((i) => bs.some((j) => i !== j && adjacent(i, j)))) priorAdj += penalty
      } else if (as.some((i) => bs.some((j) => i !== j && layout.borders.some((s) => joins(s, i, j))))) {
        priorAdj += penalty
      }
    }
    neighbours += priorAdj
  }
  for (const s of doors) {
    if (s.before < 0 || s.after < 0) continue
    ways += distance(bays[s.before]!.box, bays[s.after]!.box) * 0.28
    if (!order[s.before]!.day || !order[s.after]!.day) ways += 2
  }
  return { sizes, shape, light, ways, neighbours, priorAdj, stack, dark, narrow }
}

/** House-wide evaluation of compiled `priors.adjacency`, shared by complete search ranking and `scoreChoice`. */
function houseAdjacencyPriorCost(brief: Brief, floors: readonly { layout: Layout; order: Need[] }[]): number {
  const list = brief.wishes.priors?.adjacency
  if (!list?.length) return 0
  const adjacent = (level: number, i: number, j: number) => floors[level]!.layout.links.some((s) => joins(s, i, j))
  let neighbours = 0
  for (const {
    pair: [ka, kb],
    weight,
  } of list) {
    if (!weight) continue
    const as = floors.flatMap((fl, level) =>
      fl.order.flatMap((n, index) => (n.purpose.id === ka ? [{ level, index }] : [])),
    )
    const bs = floors.flatMap((fl, level) =>
      fl.order.flatMap((n, index) => (n.purpose.id === kb ? [{ level, index }] : [])),
    )
    if (!as.length || !bs.length) continue
    const penalty = (Math.abs(weight) / 100) * 30
    if (weight > 0) {
      const touches = as.some((a) =>
        bs.some((b) => a.level === b.level && a.index !== b.index && adjacent(a.level, a.index, b.index)),
      )
      if (!touches) neighbours += penalty
    } else {
      const shares = as.some((a) =>
        bs.some(
          (b) =>
            a.level === b.level &&
            a.index !== b.index &&
            floors[a.level]!.layout.borders.some((s) => joins(s, a.index, b.index)),
        ),
      )
      if (shares) neighbours += penalty
    }
  }
  return neighbours
}

/** Shared house-wide costs: circulation share, target area deviation, and stacked walls across storeys. */
function houseParts(
  brief: Brief,
  layouts: readonly Layout[],
): { sizes: number; ways: number; stack: number; space: number; passage: number } {
  let space = 0,
    passage = 0,
    stack = 0
  for (const [i, layout] of layouts.entries()) {
    const area = layout.circulation - (i ? 4 : 0)
    passage += area * 0.9
    space += area * 0.9 + layout.bays.reduce((s, b) => s + b.size, 0)
    const below = layouts[i - 1]
    if (!below) continue
    for (const s of layout.borders)
      if (!outside(s))
        for (const t of below.borders)
          if (!outside(t) && s.axis === t.axis && s.line === t.line)
            stack -= 0.38 * Math.max(0, Math.min(s.end, t.end) - Math.max(s.start, t.start))
  }
  const ways = 0.35 * passage + 550 * Math.max(0, passage / space - 0.115)
  const sizes = brief.wishes.area ? 200 * ((space - brief.area) / brief.area) ** 2 : 0
  return { sizes, ways, stack, space, passage }
}

export const joins = (s: Border, a: number, b: number) =>
  (s.before === a && s.after === b) || (s.before === b && s.after === a)

/** The first door into a room, and which rooms could not be reached. Only day rooms may be on the way to another. */
export function connectAll(layout: Layout, order: Need[], open: boolean): { doors: Border[]; unreachable: string[] } {
  const { links, bays } = layout
  const doors = new Map<number, Border>()
  const living = order.findIndex((n) => n.purpose === LIVING)
  const through = open && living >= 0 && bays[living]!.hall
  for (const [i, bay] of bays.entries()) {
    if (!bay.hall) continue
    if (through && order[i]!.day && links.some((s) => joins(s, i, living))) continue
    doors.set(i, bay.hall)
  }
  for (const i of doors.keys()) {
    if (!order[i]!.day) continue
    for (const s of links) {
      const other = s.before === i ? s.after : s.after === i ? s.before : HALL
      if (other >= 0 && !doors.has(other)) doors.set(other, s)
    }
  }
  const unreachable = order.flatMap((n, i) => (doors.has(i) ? [] : [n.id]))
  const result = [...doors.values()]
  const dining = order.findIndex((n) => n.purpose === DINING)
  const kitchen = order.findIndex((n) => n.purpose === KITCHEN)
  for (const a of [kitchen, living]) {
    const b = dining >= 0 ? dining : living
    if (a < 0 || b < 0) continue
    const door = links.find((s) => joins(s, a, b))
    if (door && !result.includes(door)) result.push(door)
  }
  // Leave one wall for the kitchen units if there is already a way through the dining room.
  const final =
    dining >= 0 &&
    kitchen >= 0 &&
    living >= 0 &&
    result.some((s) => joins(s, dining, living)) &&
    result.some((s) => joins(s, dining, kitchen))
      ? result.filter((s) => !joins(s, kitchen, living))
      : result
  return { doors: final, unreachable }
}

/** The first door into a room. Only day rooms may be on the way to another. */
function connect(layout: Layout, order: Need[], open: boolean): Border[] | undefined {
  const { doors, unreachable } = connectAll(layout, order, open)
  return unreachable.length ? undefined : doors
}

function judge(brief: Brief, shell: Shell, layout: Layout, order: Need[], below?: Arrangement): Arrangement {
  const doors = connect(layout, order, shell.type === 'open')
  const part = floorParts(brief, shell, layout, order, doors ?? [], below, true)
  const invalid = part.narrow.length > 0 || part.dark.length > 0
  const cost = invalid
    ? Infinity
    : (doors ? 0 : 10000) + part.sizes + part.shape + part.light + part.ways + part.neighbours + part.stack
  return { layout, order, doors: doors ?? [], cost, priorAdj: part.priorAdj }
}

function arrange(brief: Brief, shell: Shell, layout: Layout, list: Need[], below?: Arrangement) {
  const sorted = list.toSorted((a, b) => b.target - a.target)
  const indices = layout.bays.map((_, i) => i).sort((a, b) => layout.bays[b]!.size - layout.bays[a]!.size)
  const order: Need[] = []
  for (const [k, i] of indices.entries()) order[i] = sorted[k]!
  let best = judge(brief, shell, layout, order, below)
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const trial = best.order.slice()
        ;[trial[i], trial[j]] = [trial[j]!, trial[i]!]
        const next = judge(brief, shell, layout, trial, below)
        if (next.cost < best.cost) best = next
      }
  return best
}

/** How much inner wall has another under it, and how much of the house is hall and landing. */
function compare(brief: Brief, shell: Shell, floors: Arrangement[]): Choice {
  const own = floors.reduce((sum, { cost, priorAdj = 0 }) => sum + cost - priorAdj, 0)
  const priorAdj = houseAdjacencyPriorCost(brief, floors)
  const whole = houseParts(
    brief,
    floors.map(({ layout }) => layout),
  )
  return { shell, floors, cost: own + priorAdj + whole.sizes + whole.ways + whole.stack }
}

/** Slide one partition. Every room ending on it has to follow. Outer walls and the stairwell stay. */
function slide(layout: Layout, s: Border, by: number, stairs: boolean) {
  const axis = s.axis === 1 ? 0 : 1
  const end = axis + 2
  if (layout.borders.some((t) => t.axis === s.axis && t.line === s.line && Math.min(t.before, t.after) < 0)) return
  const rooms: Rect[] = []
  for (const box of layout.rooms) {
    const r: Rect = [...box]
    for (const k of [axis, end]) if (r[k] === s.line) r[k] = cm(s.line + by)
    if (r[end]! - r[axis] < 1.55) return
    rooms.push(r)
  }
  return layoutOf({ hall: layout.hall, rooms }, stairs)
}

function improve(brief: Brief, first: Choice, k: number) {
  let best = first
  const { shell } = first
  for (let i = 0; i < 48; i++) {
    const roll = (key: string) => chance(brief.seed, k, i, key)
    const at = i % best.floors.length
    const { layout, order } = best.floors[at]!
    const inner = layout.borders.filter((s) => s.before >= 0 && s.after >= 0)
    if (!inner.length) continue
    const s = inner[Math.floor(roll('wall') * inner.length)]!
    const changed = slide(layout, s, (roll('by') - 0.5) * (i < 24 ? 1.6 : 0.6), shell.stairs !== undefined)
    if (!changed) continue
    const floors = best.floors.slice()
    floors[at] = judge(brief, shell, changed, order, floors[at - 1])
    const above = floors[at + 1]
    if (above) floors[at + 1] = judge(brief, shell, above.layout, above.order, floors[at])
    const next = compare(brief, shell, floors)
    if (next.cost < best.cost) best = next
  }
  return best
}

export interface PlanScore {
  /** Lower is better: room sizes against usual/least/most (and wishes.sizes / wishes.area). */
  sizes: number
  /** Lower is better: room widths and proportions. */
  shape: number
  /** Lower is better: daylight, garden, sun, street, and kitchen side. Can be slightly negative for bonuses. */
  light: number
  /** Lower is better: hall access, walk lengths, bedroom-to-bath distance, and hall share. */
  ways: number
  /** Lower is better: kitchen-dining adjacency and near/away pairs. */
  neighbours: number
  /** Multi-storey alignment of wet rooms and inner walls (negative = aligned, 0 on one storey). */
  stack: number
  /** Share of floor area taken by hall and landings (0 to 1). */
  hallShare: number
  /** Inner doors and passages that will be drawn, as `[fromId, toId]` pairs (`"hall"` / `"landing"` for the floor hall). */
  doors: [string, string][]
  /** Room ids with no way in from the hall. */
  unreachable: string[]
  /** Room ids that need daylight but have no outer wall wide enough for a window. */
  dark: string[]
  /** Room ids whose shorter clear side is under 1.32 m. */
  narrow: string[]
}

/** The same taste as `growPlan`, broken into named parts instead of one sum. */
export function scoreChoice(
  brief: Brief,
  shell: Shell,
  floors: { layout: Layout; order: Need[]; doors: Border[]; unreachable: string[] }[],
): PlanScore {
  let sizes = 0,
    shape = 0,
    light = 0,
    ways = 0,
    neighbours = 0,
    stack = 0
  const unreachable: string[] = []
  const dark: string[] = []
  const narrow: string[] = []
  const doors: [string, string][] = []
  const loc = new Map<string, { level: number; index: number }>()

  for (const [level, floor] of floors.entries()) {
    const part = floorParts(brief, shell, floor.layout, floor.order, floor.doors, floors[level - 1], false, true)
    sizes += part.sizes
    shape += part.shape
    light += part.light
    ways += part.ways
    stack += part.stack
    unreachable.push(...floor.unreachable)
    dark.push(...part.dark)
    narrow.push(...part.narrow)
    const hallId = level ? 'landing' : 'hall'
    for (const s of floor.doors) {
      const a = s.before >= 0 ? floor.order[s.before]!.id : hallId
      const b = s.after >= 0 ? floor.order[s.after]!.id : hallId
      doors.push(a === hallId ? [a, b] : b === hallId ? [b, a] : [a, b])
    }
    for (const [index, n] of floor.order.entries()) loc.set(n.id, { level, index })
  }

  // Evaluate neighbour wishes across all storeys so moving a wanted neighbour upstairs does not waive the penalty.
  const adjacent = (level: number, i: number, j: number) => floors[level]!.layout.links.some((s) => joins(s, i, j))
  const kitchens = floors.flatMap((fl, level) =>
    fl.order.flatMap((n, index) => (n.purpose === KITCHEN ? [{ level, index }] : [])),
  )
  const dinings = floors.flatMap((fl, level) =>
    fl.order.flatMap((n, index) => (n.purpose === DINING ? [{ level, index }] : [])),
  )
  if (
    kitchens.length &&
    dinings.length &&
    !kitchens.some((k) => dinings.some((d) => d.level === k.level && adjacent(k.level, k.index, d.index)))
  )
    neighbours += 18
  for (const key of ['near', 'away'] as const)
    for (const [a, b] of brief.wishes[key] ?? []) {
      const la = loc.get(a),
        lb = loc.get(b)
      if (!la || !lb) continue
      const sameFloor = la.level === lb.level
      if (key === 'near' && (!sameFloor || !adjacent(la.level, la.index, lb.index))) neighbours += 65
      else if (
        key === 'away' &&
        sameFloor &&
        floors[la.level]!.layout.borders.some((s) => joins(s, la.index, lb.index))
      )
        neighbours += 65
    }
  neighbours += houseAdjacencyPriorCost(brief, floors)

  const whole = houseParts(
    brief,
    floors.map(({ layout }) => layout),
  )
  sizes += whole.sizes
  ways += whole.ways
  stack += whole.stack
  const clean = (v: number) => cm(v) + 0
  return {
    sizes: clean(sizes),
    shape: clean(shape),
    light: clean(light),
    ways: clean(ways),
    neighbours: clean(neighbours),
    stack: clean(stack),
    hallShare: whole.space > 0 ? Math.round((whole.passage / whole.space) * 1000) / 1000 : 0,
    doors,
    unreachable,
    dark,
    narrow,
  }
}

export function search(brief: Brief): Choice[] {
  const choices: Choice[] = []
  const byCost = (a: Choice, b: Choice) => a.cost - b.cost
  for (let i = 0; i < 160; i++) {
    const shell = shellOf(brief, i)
    const floors: Arrangement[] = []
    for (const [j, list] of brief.levels.entries()) {
      const divided = divideFloor(shell, list.length, j, brief.seed, i)
      if (!divided) break
      const layout = layoutOf(divided, shell.stairs !== undefined)
      const floor = arrange(brief, shell, layout, list, floors.at(-1))
      if (!floor.doors.length || !Number.isFinite(floor.cost)) break
      floors.push(floor)
    }
    if (floors.length === brief.levels.length) choices.push(compare(brief, shell, floors))
  }
  return choices
    .sort(byCost)
    .slice(0, 12)
    .map((c, k) => improve(brief, c, k))
    .sort(byCost)
}
