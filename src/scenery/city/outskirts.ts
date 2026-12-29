/**
 * The edge of a city. Beyond its last ways stand low houses, sheds and car parks, further out ever fewer of them between
 * gardens and fields. The ways go on through it, and narrow lanes lead from one to the next.
 */
import type { P2, Rect } from '../../house/schema.js'
import { corners, farFrom, onPlan, rectCore } from '../box.js'
import { chance, mm, pick, reach, within } from '../dice.js'
import { heightAt, nearestOn } from '../ground.js'
import { wallsOf } from '../fit.js'
import { groundSurfaces } from '../kinds.js'
import type { Layout } from '../layout.js'
import { type Box, type Grown, type GrownHouse, type Lot, type Outskirts, type Plot, USUAL } from '../schema.js'
import { RAMP } from '../stand.js'
import { kerbOf, WALK } from './grid.js'
import { type Dice, LOTS } from './lots.js'
import { type Low, lowHouse, type Manner, mannerOf } from './low.js'

/** From a pavement, a lane and another lot to a lot. */
const GAP = { walk: 1.5, lane: 1, lot: 1 }
/** From the last pavements to the middle of the lane, and how wide it is. */
const LANE = { off: [30, 40], wide: 5 } as const
/** How deep the lots behind the lane are, and how wide all of them, about; none is narrower than the least. */
const DEEP = [26, 32] as const
const WIDE = { near: 20, usual: 24, land: 38, least: 13 }
/** No row is less deep, and on one that is not as wide as this to each side there is only green. */
const LEAST = 14
const NARROW = 7
/** Of the land behind them so much are fields; and of what is built on, car parks and then sheds. */
const FIELDS = 0.75
const KINDS = { parking: 0.2, shed: 0.44 }
/** Out of a hundred lots so many are built on at the last pavement, and so many fewer at the end of it. */
const BUILT = { most: 0.98, less: 0.95 }
/** One corner of a house may be so much higher than another where the ground is levelled for it, and so much where it isn't: its walls reach as deep. */
const STEEP = { most: 2.6, least: 0.6 }
/** The same for a car park, and for a lane, which lie on the slope. */
const SLOPE = { parking: 1.2, lane: 5 }
/** From anything to water. */
const BANK = 4
/** Beyond the edge the ground is as it is there: nothing is levelled so near to it. */
const RIM = 6
/** How wide pavements are beyond the last ways. */
const WALK_ON = 2.2

/** A side of the city: numbers along it and out from its last pavement, as points of the plan. */
interface Side {
  name: 's' | 'n' | 'w' | 'e'
  /** Of what looks at the city there. */
  rotation: number
  on: (along: number, out: number) => P2
  /** Between the ways that lead out there. */
  gaps: [number, number][]
}

/** All one needs to know before something is put somewhere. */
interface Around {
  layout: Layout
  grown: Grown
  /** As far as the last pavements go. */
  edge: Rect
  wide: number
  /** The middles of the four lanes. */
  lanes: Record<Side['name'], number>
}

const sidesOf = ({ ways }: Layout, [west, south, east, north]: Rect, wide: number, lanes: Around['lanes']): Side[] => {
  const isUpright = ({ line: [a, b] }: Layout['ways'][number]) => a![0] === b![0]
  const between = (upright: boolean, from: number, to: number) => {
    const all = ways.filter((way) => isUpright(way) === upright)
    const half = all[0]!.wide / 2 + WALK + GAP.walk
    const at = all.map(({ line }) => line[0]![upright ? 0 : 1]).sort((a, b) => a - b)
    return [from, ...at.flatMap((one) => [one - half, one + half]), to]
  }
  const pairs = (cuts: number[]) =>
    cuts
      .flatMap((to, i): [number, number][] => (i % 2 ? [[cuts[i - 1]!, to]] : []))
      .filter(([a, b]) => b - a >= WIDE.least)
  /** At a corner lots end at the lane, and begin again behind it. */
  const cut = (gaps: [number, number][], at: number) =>
    gaps.flatMap(([from, to]): [number, number][] =>
      from < at && at < to
        ? pairs([from, at - LANE.wide / 2 - GAP.lane, at + LANE.wide / 2 + GAP.lane, to])
        : [[from, to]],
    )
  const across = cut(cut(pairs(between(true, west - wide, east + wide)), west - lanes.w), east + lanes.e)
  // What lies at the corners is told by the other two sides.
  const upwards = pairs(between(false, -Infinity, Infinity)).filter(
    ([a, b]) => Number.isFinite(a) && Number.isFinite(b),
  )
  return [
    { name: 's', rotation: 180, on: (along, out) => [along, south - out], gaps: across },
    { name: 'n', rotation: 0, on: (along, out) => [along, north + out], gaps: across },
    { name: 'w', rotation: 90, on: (along, out) => [west - out, along], gaps: upwards },
    { name: 'e', rotation: 270, on: (along, out) => [east + out, along], gaps: upwards },
  ]
}

/** Not in water or in the hills of the horizon, which stand around the corners of the ground. */
function isFree({ layout: { water, size }, grown }: Around, box: Box): boolean {
  const around = [box.at, ...corners(box)]
  if (grown.ground.horizon && around.some((p) => reach(...p) > reach(size / 2, size / 2))) return false
  return !water || (!water.isNear(box, BANK) && around.every((p) => water.off(p) >= BANK))
}

/** How high the ground is at the corners of something, the lowest and the highest. */
function heightsOf({ grown }: Around, box: Box): [least: number, most: number] {
  const heights = [box.at, ...corners(box)].map((p) => heightAt(grown, p))
  return [Math.min(...heights), Math.max(...heights)]
}

/** The houses of the block a lot lies at: nothing where more than half of its plots are empty, for there the city ends before. A park has none. */
function besides({ layout, grown }: Around, p: P2): GrownHouse[] | undefined {
  const own = layout.city!.blocks.filter(({ id }) => id)
  const { id: block, is } = own.reduce((a, b) => (farFrom(b, p) < farFrom(a, p) ? b : a))
  if (is) return []
  const isIn = (plot: Plot) => plot.block === block
  const ids = new Set(layout.used.filter(isIn).map(({ id }) => id))
  return 2 * ids.size > layout.plots.filter(isIn).length ? grown.houses.filter(({ id }) => ids.has(id)) : undefined
}

/** A lane all around, cut where a way crosses it. At a corner it is there with both of its pieces or not at all. */
function lanesOf(around: Around): Outskirts['lanes'] {
  const { edge: [west, south, east, north], lanes, layout } = around // prettier-ignore
  const [w, s, e, n] = [west - lanes.w, south - lanes.s, east + lanes.e, north + lanes.n].map(mm) as Rect
  const [ups, overs] = [true, false].map((upright) =>
    layout.ways
      .filter(({ line: [a, b] }) => (a![0] === b![0]) === upright)
      .map(({ line, wide }) => ({ at: line[0]![upright ? 0 : 1], half: wide * 0.49 }))
      .sort((a, b) => a.at - b.at),
  ) as [{ at: number; half: number }[], { at: number; half: number }[]]
  const ends = (list: typeof ups) => [list[0]!, list.at(-1)!] as const
  const inner = (list: typeof ups, on: (n: number) => P2): P2[][] =>
    list.slice(1).map((one, i) => [on(mm(list[i]!.at + list[i]!.half)), on(mm(one.at - one.half))])
  const [[left, right], [low, high]] = [ends(ups), ends(overs)]
  const lines: P2[][] = [
    ...inner(ups, (x) => [x, s]),
    ...inner(ups, (x) => [x, n]),
    ...inner(overs, (y) => [w, y]),
    ...inner(overs, (y) => [e, y]),
    [[mm(left.at - left.half), s], [w, s], [w, mm(low.at - low.half)]],
    [[mm(right.at + right.half), s], [e, s], [e, mm(low.at - low.half)]],
    [[mm(left.at - left.half), n], [w, n], [w, mm(high.at + high.half)]],
    [[mm(right.at + right.half), n], [e, n], [e, mm(high.at + high.half)]],
  ] // prettier-ignore
  const isOpen = (line: P2[]) =>
    line.slice(1).every((b, i) => {
      const a = line[i]!
      const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const half: P2 = [Math.abs(a[0] - b[0]) / 2 + LANE.wide / 2, Math.abs(a[1] - b[1]) / 2 + LANE.wide / 2]
      const box: Box = { at: [x, y], rotation: 0, half }
      const [least, most] = heightsOf(around, box)
      return isFree(around, box) && most - least < SLOPE.lane && besides(around, [x, y]) !== undefined
    })
  return lines.filter(isOpen).map((line) => ({ line, wide: LANE.wide }))
}

/** Beside each way as far as the lane, where that is there: a narrow end of a pavement has them already. */
function walksOf(around: Around, sides: readonly Side[], built: Outskirts['lanes']): Box[] {
  const { lanes, layout } = around
  return sides.flatMap(({ name, on }) => {
    const isAcross = name === 's' || name === 'n'
    const [from, to] = [RAMP - WALK, lanes[name] - LANE.wide / 2]
    return layout.ways
      .filter(({ line: [a, b] }) => (a![0] === b![0]) === isAcross)
      .flatMap(({ line, wide }) =>
        [-1, 1].flatMap((side): Box[] => {
          const at = line[0]![isAcross ? 0 : 1] + side * (kerbOf(wide) + WALK_ON / 2)
          const isLed = built.some((lane) => nearestOn(lane.line, on(at, lanes[name])).far < LANE.wide)
          const half: P2 = [WALK_ON / 2, (to - from) / 2]
          const box: Box = { at: on(at, (from + to) / 2).map(mm) as P2, rotation: 0, half: isAcross ? half : [half[1], half[0]] } // prettier-ignore
          return isLed && isFree(around, box) ? [box] : []
        }),
      )
  })
}

/** Side by side along each gap, none as wide as its neighbour. */
function lotsAlong([from, to]: [number, number], usual: number, dice: Dice): [number, number][] {
  const count = Math.max(1, Math.round((to - from) / usual))
  const cuts = Array.from({ length: count + 1 }, (_, i) =>
    i === 0 || i === count ? 0 : 0.36 * (dice(`cut ${i}`) - 0.5),
  ).map((by, i) => from + ((to - from) * (i + by)) / count)
  return cuts.slice(1).map((end, i) => [cuts[i]! + GAP.lot / 2, end - GAP.lot / 2])
}

/** A house on its lot, or nothing where the ground is too steep. `isRaised`: the ground has to be levelled for it. */
function standing(
  around: Around,
  lot: Box,
  { at, ...looks }: Low & { at: P2 },
): (Omit<GrownHouse, 'id'> & { isRaised: boolean }) | undefined {
  // prettier-ignore
  const house = lowHouse(looks)
  const walls = wallsOf(house)
  const half: P2 = [mm((walls[2] - walls[0]) / 2), mm((walls[3] - walls[1]) / 2)]
  const box: Box = { at: onPlan(lot, at).map(mm) as P2, rotation: lot.rotation, half }
  const [least, most] = heightsOf(around, box)
  const isInside = Math.max(...box.at.map(Math.abs)) + reach(...half) < around.layout.size / 2 - RIM
  if (most - least > (isInside ? STEEP.most : STEEP.least)) return undefined
  const isRaised = isInside && most - least > 0.05
  return { ...box, height: mm(isRaised ? (least + most) / 2 : most), house, walls, isRaised }
}

/** What there is room for on a lot. `isLand`: too far out for houses. */
function kindOf(
  { half: [w, d] }: Box,
  manner: Manner | undefined,
  { out, isLand, dice }: { out: number; isLand: boolean; dice: Dice },
): Lot['kind'] {
  // prettier-ignore
  if (isLand) return dice('field') < FIELDS ? 'field' : 'green'
  if (w < NARROW || dice('built') > BUILT.most - BUILT.less * out) return 'green'
  const what = dice('what')
  // Beside tents there are no houses.
  if (!manner) return what < 0.4 ? 'parking' : 'green'
  if (what < KINDS.parking) return 'parking'
  return what < KINDS.shed && d > 12 ? 'shed' : 'house'
}

export interface Edge {
  outskirts: Outskirts
  /** Where the ground has to be levelled, and how high it is there. */
  raised: GrownHouse[]
  /** For trees, on top of those the place has. */
  groves: P2[]
  /** Whether no tree may grow there by itself. */
  isTaken: (p: P2) => boolean
}

interface Row {
  from: number
  to: number
  usual: number
  isLand: boolean
}
/** From the last pavements outwards: at the way there, behind the lane, and land. */
function rowsOf(lane: number, deep: number, wide: number): Row[] {
  const back = lane + LANE.wide / 2 + GAP.lane
  const all = [
    { from: GAP.walk, to: Math.min(wide, lane - LANE.wide / 2 - GAP.lane), usual: WIDE.near, isLand: false },
    { from: back, to: back + deep, usual: WIDE.usual, isLand: false },
    { from: back + deep + 2, to: wide, usual: WIDE.land, isLand: true },
  ]
  return all.filter(({ from, to }) => to <= wide && to - from >= LEAST)
}

/** Nothing where the city ends at its last ways, or has no houses there. The houses are those of the plots. */
export function outskirtsOf(layout: Layout, grown: Grown, wide = USUAL.outskirts): Edge | undefined {
  const { city, seed } = layout
  if (!city || !wide) return undefined
  const inset = RAMP - WALK
  const edge = city.bounds.map((n, i) => (i < 2 ? n + inset : n - inset)) as Rect
  const off = (side: string) => within(LANE.off, seed, 'outskirts', 'lane', side)
  const around: Around = { layout, grown, edge, wide, lanes: { s: off('s'), n: off('n'), w: off('w'), e: off('e') } }
  const sides = sidesOf(layout, edge, wide, around.lanes)
  const core = rectCore(edge)
  const { kind: ground = 'meadow' } = grown.ground
  const { way, walk } = groundSurfaces(grown.ground, city)
  const lots: Lot[] = []
  const houses: GrownHouse[] = []
  const raised: GrownHouse[] = []
  const groves: P2[] = []
  for (const side of sides) {
    const deep = within(DEEP, seed, 'outskirts', 'deep', side.name)
    for (const [r, row] of rowsOf(around.lanes[side.name], deep, wide).entries())
      for (const [g, gap] of side.gaps.entries()) {
        const own = [seed, 'outskirts', side.name, r, g] as const
        for (const [i, [from, to]] of lotsAlong(gap, row.usual, (name) => chance(...own, name)).entries()) {
          const dice: Dice = (name) => chance(...own, i, name)
          // The last ones don't end in one line.
          const end = row.isLand ? row.to - (row.to - row.from) * 0.4 * dice('end') : row.to
          const at = side.on((from + to) / 2, (row.from + end) / 2).map(mm) as P2
          const box: Box = { at, rotation: side.rotation, half: [mm((to - from) / 2), mm((end - row.from) / 2)] }
          const out = core.off(at) / wide
          const beside = out > 1 || !isFree(around, box) ? undefined : besides(around, at)
          if (!beside) continue
          const manner = beside.length ? mannerOf(pick(beside, ...own, i, 'like').house) : undefined
          // A park goes on as green.
          let kind = beside.length || row.isLand ? kindOf(box, manner, { out, isLand: row.isLand, dice }) : 'green'
          const [least, most] = heightsOf(around, box)
          if ((kind === 'parking' && most - least > SLOPE.parking) || (kind === 'field' && ground !== 'meadow')) kind = 'green' // prettier-ignore
          const on = (what: Lot['kind']) => LOTS[what]({ box, manner: manner!, out, dice, ground, way, walk: walk! })
          let made = on(kind)
          const house = made.low && standing(around, box, made.low)
          if (made.low && !house) made = on('green')
          if (house) {
            const { isRaised, ...rest } = house
            const one: GrownHouse = { id: `outskirts-${houses.length + 1}`, ...rest }
            houses.push(one)
            if (isRaised) raised.push(one)
          }
          lots.push({ ...box, ...made.lot })
          groves.push(...(made.trees ?? []))
        }
      }
  }
  // Nothing but land would only be told as something it isn't.
  if (lots.every(({ kind }) => kind === 'green' || kind === 'field')) return undefined
  const lanes = wide >= Math.max(...Object.values(around.lanes)) + LANE.wide / 2 ? lanesOf(around) : []
  const walks = walksOf(around, sides, lanes)
  const taken: Box[] = [...lots.filter(({ kind }) => kind !== 'green'), ...walks]
  return {
    outskirts: { wide, lanes, walks, lots, houses },
    raised,
    groves,
    isTaken: (p) =>
      taken.some((box) => farFrom(box, p) < 0.8) ||
      lanes.some(({ line, wide: broad }) => nearestOn(line, p).far < broad / 2 + 1.5),
  }
}
