/** What makes the ways of a city its streets: traffic lights where they cross, cars, and small things along the pavements. */
import { pointInPolygon } from '../../house/plan.js'
import type { House, P2 } from '../../house/schema.js'
import { gradeOf, isGraded } from '../grades.js'
import { nearestOn } from '../ground.js'
import { angleOf, chance, cm, mm, pick, reach } from '../dice.js'
import { corners, farFrom, meet, onPlan } from '../box.js'
import { LEVEL, outOf } from '../stand.js'
import { nearGround, occupies } from '../regions.js'
import type { Layout } from '../layout.js'
import type { Garden, Grown, Plot, Way } from '../schema.js'
import { lengthOf } from '../ways.js'
import { frontDoor } from './around.js'
import { parkedCar, type StreetKind, streetThing } from './ids.js'
import type { Site } from './site.js'
import { beside, type Wanted } from './things.js'
import type { Decided } from './words.js'

/** From both kerbs to a pole at a corner: before the crossings, where nobody walks. */
const POLE = 0.35
/** The arm of a traffic light ends so far before the middle of the way. */
const SHORT = 0.9

/** All that lies across a way within the city: metres along it, and how wide that is from kerb to kerb. */
interface Cross {
  way: Way
  metres: number
  at: P2
  half: number
}
const isUpright = ({ line }: Way) => line[0]![0] === line[1]![0]
const halfOf = ({ wide }: Way) => wide * LEVEL

function crossesOf(way: Way, ways: readonly Way[]): Cross[] {
  const [x, y] = way.line[0]!
  return ways
    .filter((other) => isUpright(other) !== isUpright(way))
    .map((other): Cross => {
      const at: P2 = isUpright(way) ? [x, other.line[0]![1]] : [other.line[0]![0], y]
      return { way: other, metres: mm(Math.abs(at[0] - x) + Math.abs(at[1] - y)), at, half: halfOf(other) }
    })
    .sort((a, b) => a.metres - b.metres)
}

/** One for each direction, behind the crossing and on its right, with the arm over the lanes that come to it. All along the avenues it is green. */
export function* trafficLights(site: Site, { signals }: Decided): Generator<Wanted> {
  const { layout } = site
  if (!signals || !layout.city) return
  for (const way of layout.ways)
    for (const [i, cross] of crossesOf(way, layout.ways).entries())
      for (const side of [0, 1]) {
        const half = halfOf(way)
        const arm = Math.round((half - SHORT) * 10) / 10
        const lit = isUpright(way) ? 'green' : 'red'
        // Its lamps look at those who come: at 0 at those who drive to the north.
        const rotation = (isUpright(way) ? 0 : 270) + 180 * side
        const at = onPlan({ at: cross.at, rotation }, [half + POLE - arm / 2, cross.half + POLE])
        site.take(onPlan({ at: cross.at, rotation }, [half + POLE, cross.half + POLE]), 0.25)
        yield {
          id: streetThing(way, 'trafficlight', 2 * i + side + 1),
          from: 'trafficlight',
          at: [mm(at[0]), mm(at[1])],
          rotation: rotation % 360,
          seed: '',
          options: { arm, lit },
          isDim: true,
        }
      }
}

interface Small {
  /** Metres from one place for it to the next along a pavement, and how many of these places have it. */
  each: number
  share: number
  /** From the kerb to its middle, and as wide and deep as it is, to each side. */
  off: number
  half: P2
  /** So much stays free behind it, for those who walk. */
  behind: number
  /** Its front is to the houses. */
  isTurned?: true
  on: 'all' | 'avenues'
}
/** The largest first: for these there is room at the fewest places. */
const SMALL: Partial<Record<StreetKind, Small>> = {
  busstop: { each: 96, share: 0.8, off: 1.15, half: [1.85, 0.7], behind: 1.2, on: 'avenues' },
  newsstand: { each: 104, share: 0.6, off: 1.45, half: [1.4, 0.98], behind: 1, isTurned: true, on: 'avenues' },
  mailbox: { each: 78, share: 0.6, off: 0.78, half: [0.3, 0.32], behind: 1.6, isTurned: true, on: 'all' },
  hydrant: { each: 56, share: 0.85, off: 0.7, half: [0.24, 0.24], behind: 1.6, on: 'all' },
}
const TRIES = [0, 2, -2, 4, -4, 7, -7, 10, -10, 14, -14]

/** Whether all of something has room there: a row of circles as deep as it is. */
const hasRoom = (site: Site, box: { at: P2; rotation: number }, [w, d]: P2, behind: number): boolean => {
  const count = Math.max(1, Math.ceil(w / d))
  const spots = Array.from({ length: count }, (_, i) => (count > 1 ? (w - d) * ((2 * i) / (count - 1) - 1) : 0))
  return (
    corners({ ...box, half: [w, d] }).every((p) => site.isPaved(p)) &&
    spots.every((x) => site.isFree(onPlan(box, [x, 0]), d, behind))
  )
}

export function* onPavements(site: Site, { pavements }: Decided): Generator<Wanted> {
  const { city, ways, seed } = site.layout
  if (!pavements || !city) return
  for (const [from, small] of Object.entries(SMALL) as [StreetKind, Small][])
    for (const way of ways) {
      if (small.on === 'avenues' && !isUpright(way)) continue
      const roll = (...more: (string | number)[]) => chance(seed, 'streets', from, way.id, ...more)
      const long = lengthOf(way.line)
      let n = 0
      for (let i = 0; i * small.each < long; i++)
        for (const side of [1, -1]) {
          const middle = (i + 0.2 + 0.6 * roll('at', i, side)) * small.each
          for (const by of roll('is', i, side) < small.share ? TRIES : []) {
            const spot = beside(way, middle + by, side, halfOf(way) + small.off)
            if (!spot || outOf(city, spot.at) > 0) continue
            const rotation = cm((spot.ahead + (side > 0 !== !small.isTurned ? 180 : 0) + 360) % 360)
            const box = { at: spot.at.map(mm) as P2, rotation }
            if (!hasRoom(site, box, small.half, small.behind)) continue
            for (const x of [-1, 0, 1]) site.take(onPlan(box, [x * (small.half[0] - small.half[1]), 0]), small.half[1])
            yield { id: streetThing(way, from, ++n), from, ...box, seed: '' }
            break
          }
        }
    }
}

/** From one place for a car to the next, and as long as it is, to each side. */
const PLACES = { each: 7, half: 3.1 }
/** From the kerb to the middle of one that is parked. */
const PARKED = 1.18
/** From the kerb of the way across: past the crossing, and a little more. */
const BEFORE = 4.4
/** One in so many of the places in the lanes is as good as one at the kerb. */
const DRIVING = 0.22
/** More than this from one end to the other, and it would stand in the ground. */
const STEEP = 0.1
const KINDS = ['sedan', 'sedan', 'sedan', 'taxi', 'taxi', 'family', 'family', 'van', 'pickup', 'truck']
/** On the avenues there are more of these. */
const TAXIS = 0.3

/** They drive on the right. Each place has its own chance, so that a few more leave the others where they are. */
export function* cars(site: Site, { cars: count }: Decided, gardens: Garden[]): Generator<Wanted> {
  const { city, ways, seed } = site.layout
  if (!count) return
  if (site.layout.streets?.frontage === 'garden') return yield* atKerb(site, count, gardens)
  if (!city) return
  const doors = site.arounds.flatMap(({ door, toPlan }) => (door ? [toPlan(door.at)] : []))
  const places = ways.flatMap((way) => {
    const crosses = crossesOf(way, ways)
    const half = halfOf(way)
    const [from, to] = [crosses[0]!, crosses.at(-1)!]
    const roll = (...more: (string | number)[]) => chance(seed, 'streets', 'car', way.id, ...more)
    // In a street there is only room for those at one of its kerbs.
    const kerbs = isUpright(way) ? [1, -1] : [roll('kerb') < 0.5 ? 1 : -1]
    const isClear = (metres: number) =>
      crosses.every((cross) => Math.abs(cross.metres - metres) > cross.half + BEFORE + PLACES.half)
    const all: { way: Way; at: P2; rotation: number; order: number; rank: number; key: string }[] = []
    for (let i = 0, metres = from.metres; metres < to.metres; metres = from.metres + ++i * PLACES.each) {
      if (!isClear(metres)) continue
      for (const lane of ['kerb', 'way'] as const)
        for (const side of lane === 'kerb' ? kerbs : [1, -1]) {
          if (lane === 'way' && !isUpright(way) && kerbs.includes(side)) continue
          const off = lane === 'kerb' ? half - PARKED : isUpright(way) ? half * 0.27 : half * 0.5
          const spot = beside(way, metres + (lane === 'way' ? 0.8 * (roll('by', i, side) - 0.5) : 0), side, off)
          if (!spot) continue
          const at = spot.at.map(mm) as P2
          const toKerb = beside(way, metres, side, half)!.at
          if (lane === 'kerb' && doors.some((door) => isBefore(door, toKerb, at, isUpright(way)))) continue
          // Its nose is in the south: to the right of who goes along the way one drives with it.
          const rotation = cm((spot.ahead + (side < 0 ? 90 : 270) + 360) % 360)
          const key = `${i} ${side} ${lane}`
          all.push({ way, at, rotation, order: metres, key, rank: roll('rank', key) / (lane === 'way' ? DRIVING : 1) })
        }
    }
    return all
  })
  const taken = new Set<(typeof places)[number]>()
  for (const place of places.toSorted((a, b) => a.rank - b.rank)) {
    if (taken.size === count) break
    if (stands(site, place.at, place.rotation)) taken.add(place)
  }
  const numbers = new Map<string, number>()
  for (const place of places) {
    const { way, at, rotation, key } = place
    // The number of its place, also when others are empty: `changes` mean the same car with more or fewer of them.
    const n = (numbers.get(way.id) ?? 0) + 1
    numbers.set(way.id, n)
    if (!taken.has(place)) continue
    const own = [seed, 'streets', 'car', way.id, key] as const
    const isTaxi = isUpright(way) && chance(...own, 'taxi') < TAXIS
    yield {
      id: streetThing(way, 'car', n),
      from: 'car',
      at,
      rotation,
      // Alike when they are of one kind and one of a few colors.
      seed: `${Math.floor(12 * chance(...own, 'color'))}`,
      options: { kind: isTaxi ? 'taxi' : pick(KINDS, ...own, 'kind') },
      isDim: true,
    }
  }
}

// The kerb on one side only. Leave room at junctions, drives and gates and stay clear of sharp bends.
function* atKerb(site: Site, count: number, gardens: Garden[]): Generator<Wanted> {
  const { seed, ways, used } = site.layout
  const places: (Wanted & { rank: number })[] = []
  for (const way of ways) {
    if (way.is === 'footpath' || way.wide < 5) continue
    const hand = pick([-1, 1], seed, way.id, 'kerb')
    const length = lengthOf(way.line)
    const plots = used.filter((plot) => plot.way === way.id)
    const regions = site.layout.free?.regions
    for (let n = 1; n * PLACES.each < length - 5; n++) {
      const m = n * PLACES.each
      const spot = beside(way, m, hand, halfOf(way) - PARKED)!
      const { at, ahead } = spot
      if ((!nearGround(regions, at, 10) && !plots.some((plot) => farFrom(plot, at) < 10)) || !site.isDry(at, 4))
        continue
      if (ways.some((other) => other !== way && nearestOn(other.line, at).far < other.wide / 2 + 4)) continue
      if (gardens.some(({ path }) => path && nearestOn(path.line, at).far < 3.2)) continue
      if (site.land.fronts?.some((box) => farFrom(box, at) < 3.6)) continue
      const rotation = cm((ahead + (hand < 0 ? 90 : 270) + 360) % 360)
      const box = { at, rotation, half: [1, 2.4] as P2 }
      if (site.meetsStreet(box, true) || regions?.some((region) => occupies(region, box))) continue
      if (corners(box).some((p) => nearestOn(way.line, p).far > halfOf(way) || site.isPaved(p))) continue
      if (!isLevel(site, at, rotation)) continue
      const id = streetThing(way, 'car', n)
      places.push({
        id,
        from: 'car',
        at,
        rotation,
        seed: String(Math.floor(chance(seed, id, 'paint') * 10)),
        options: { kind: pick(['sedan', 'family'], seed, id, 'kind') },
        rank: chance(seed, id, 'park'),
      })
    }
  }
  for (const { rank: _, ...one } of places.sort((a, b) => a.rank - b.rank).slice(0, count)) yield one
}

/** So much of all cars is beyond the last ways, and they are of these kinds. */
const OUTSIDE = { share: 0.22, kinds: KINDS.filter((kind) => kind !== 'taxi' && kind !== 'truck') }

/** In the car parks and yards at the edge of the city: each bay has its own chance and its own number. */
export function* parkedCars(site: Site, { cars: count }: Decided): Generator<Wanted> {
  const { seed } = site.layout
  const bays = (site.land.city?.outskirts?.lots ?? []).flatMap(({ bays: own = [] }) => own)
  const all = bays
    .map((bay, i) => ({ ...bay, n: i + 1, rank: chance(seed, 'outskirts', 'car', i + 1) }))
    .filter(({ at, rotation }) => isLevel(site, at, rotation))
  const taken = all.toSorted((a, b) => a.rank - b.rank).slice(0, Math.round(count * OUTSIDE.share))
  for (const { at, rotation, n } of taken.sort((a, b) => a.n - b.n)) {
    const own = [seed, 'outskirts', 'car', n] as const
    yield {
      id: parkedCar(n),
      from: 'car',
      at,
      rotation,
      seed: `${Math.floor(12 * chance(...own, 'color'))}`,
      options: { kind: pick(OUTSIDE.kinds, ...own, 'kind') },
      isDim: true,
    }
  }
}

/** Whether somebody who comes out of a door would go straight into it: `across` the way there is only the pavement between them. */
function isBefore(door: P2, kerb: P2, at: P2, isAvenue: boolean): boolean {
  const [along, across] = isAvenue ? [1, 0] : [0, 1]
  return Math.abs(door[along]! - at[along]!) < PLACES.half + 0.3 && Math.abs(door[across]! - kerb[across]!) < 8
}

/** On dry and level ground, and not on a bridge. */
function stands(site: Site, at: P2, rotation: number): boolean {
  if (outOf(site.layout.city!, at) > 0 || !site.isDry(at, PLACES.half)) return false
  const isOnBridge = (site.land.water?.bridges ?? []).some((deck) => nearestOn(endsOf(deck), at).far < PLACES.half + 6)
  if (isOnBridge) return false
  return isLevel(site, at, rotation)
}
function isLevel(site: Site, at: P2, rotation: number): boolean {
  const heights = [-1, 1].map((end) => site.height(onPlan({ at, rotation }, [0, end * PLACES.half])))
  return Math.abs(heights[0]! - heights[1]!) < STEEP
}
const endsOf = (deck: { at: P2; rotation: number; half: P2 }): P2[] =>
  [-1, 1].map((end) => onPlan(deck, [end * deck.half[0], 0]))

export function pathsOf({ ways, used, square, streets, water, free }: Layout): string[] {
  if (free || streets?.canals || streets?.frontage === 'garden' || isGraded(ways)) return []
  const built = new Set(used.map((plot) => plot.way))
  for (const bridge of water?.bridges ?? []) built.add(bridge.way)
  return ways
    .filter(
      (way) =>
        way.is !== 'street' &&
        way.walk === undefined &&
        way.kerb === undefined &&
        !built.has(way.id) &&
        way.line.every((p) => square.off(p) > 24),
    )
    .map((way) => way.id)
}

/** A narrow graded ramp from a footprint plot's door to the nearest clear graded street straight ahead. */
function doorRamp(
  plot: Plot,
  house: House,
  { ways, used, streets, water, free }: Pick<Layout, 'free' | 'ways' | 'used' | 'streets' | 'water'>,
): NonNullable<Grown['fronts']>[number] | undefined {
  const door = frontDoor(house)
  if (!door) return undefined
  const doorWorld = onPlan(plot, [door.at[0] - plot.half[0], door.at[1] - plot.half[1]])
  const outWorld = onPlan({ at: [0, 0], rotation: plot.rotation }, door.out)
  const rotation = cm((Math.atan2(outWorld[0], -outWorld[1]) * 180) / Math.PI)
  const hw = mm(Math.max(0.9, door.wide / 2 + 0.35))
  const candidates: { way: Way; depth: number; ramp: NonNullable<Grown['fronts']>[number] }[] = []
  for (const way of ways) {
    if (!way.levels || way.is === 'footpath' || way.is === 'stairs') continue
    const near = nearestOn(way.line, doorWorld)
    const dx = near.at[0] - doorWorld[0]
    const dy = near.at[1] - doorWorld[1]
    const fwd = dx * outWorld[0] + dy * outWorld[1]
    const lat = Math.abs(dx * -outWorld[1] + dy * outWorld[0])
    if (fwd <= 0.2 || lat > Math.max(2, fwd * 0.6)) continue
    const depth = fwd - way.wide / 2 + 0.25
    if (depth <= 0.1 || depth > 16) continue
    const at: P2 = [
      mm(doorWorld[0] + outWorld[0] * (depth / 2 - 0.1)),
      mm(doorWorld[1] + outWorld[1] * (depth / 2 - 0.1)),
    ]
    const rampBox = { at, rotation, half: [hw, mm(depth / 2)] as P2 }
    const pts = [at, ...corners(rampBox)]
    if (water?.isNear(rampBox, 0)) continue
    if (ways.some((other) => other !== way && pts.some((p) => nearestOn(other.line, p).far < other.wide / 2 + 0.05)))
      continue
    if ((streets?.open ?? []).some(({ outline }) => pts.some((p) => pointInPolygon(p, outline)))) continue
    if (used.some((other) => other !== plot && !other.free && meet(rampBox, other))) continue
    if (free?.regions.some((region) => occupies(region, rampBox))) continue
    const height = gradeOf(way)
    const curb = (x: number) => height(onPlan(rampBox, [x, -rampBox.half[1]]))
    candidates.push({
      way,
      depth,
      ramp: { ...rampBox, levels: [curb(-hw), curb(hw), plot.height] },
    })
  }
  candidates.sort((a, b) => a.depth - b.depth)
  return candidates[0]?.ramp
}

/** In the centre the stone paving reaches the fronts of the houses. */
export function frontsOf(
  layout: Layout,
  footprints?: Record<string, P2[][]>,
  footprintHouses?: Record<string, House>,
): NonNullable<Grown['fronts']> {
  const { streets, used, ways, central, paving, water } = layout
  if (!streets || streets.frontage === 'garden') return []
  // The paving continues past end walls and empty corners along each street bounding the market.
  const fronts: NonNullable<Grown['fronts']> = []
  for (const [i, a] of paving.entries()) {
    const b = paving[(i + 1) % paving.length]!
    const at: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const way = ways.find(
      ({ line, is }) => is !== 'footpath' && [a, at, b].every((p) => nearestOn(line, p).far < 0.002),
    )
    if (!way || way.levels) continue
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    fronts.push({ at, rotation: angleOf([dx, dy]), half: [reach(dx, dy) / 2 + 1, way.wide / 2 + 1.8] })
  }
  for (const plot of used) {
    if (plot.free) continue
    if (footprints?.[plot.id]) {
      const house = footprintHouses?.[plot.id]
      const ramp = house ? doorRamp(plot, house, layout) : undefined
      if (ramp) fronts.push(ramp)
      continue
    }
    const way = ways.find((one) => one.id === plot.way)
    if (!way || (!streets.canals && !way.levels && central(plot.at) < 0.4)) continue
    const [w, d] = plot.half
    const front = onPlan(plot, [0, -d])
    const depth = nearestOn(way.line, front).far - way.wide / 2 + 0.65
    if (depth <= 0) continue
    if (way.levels) {
      const height = gradeOf(way)
      const curb = (x: number) => height(onPlan(plot, [x, -d]))
      const at = onPlan(plot, [0, -d + 0.1 - depth / 2]).map(mm) as P2
      fronts.push({ at, rotation: plot.rotation, half: [w, depth / 2], levels: [curb(-w), curb(w), plot.height] })
      continue
    }
    const inside = streets.canals ? 1.5 : 0.3
    const at = onPlan(plot, [0, -d + (inside - depth) / 2]).map(mm) as P2
    fronts.push({ at, rotation: plot.rotation, half: [w + 0.55, (depth + inside) / 2] })
    // Turn the pavement around an exposed gable where a row runs up to the next street.
    for (const side of [-1, 1]) {
      const mid = onPlan(plot, [side * w, -d * 0.25])
      const gap = Math.min(
        ...ways.filter((other) => other !== way).map((other) => nearestOn(other.line, mid).far - other.wide / 2),
      )
      if (gap > 4.5) continue
      const strip = Math.max(0.65, gap + 0.65)
      const box = {
        at: onPlan(plot, [side * (w + strip / 2 - 0.1), -d * 0.3]).map(mm) as P2,
        rotation: plot.rotation,
        half: [strip / 2, d * 0.78] as P2,
      }
      if (!water?.isNear(box, 0)) fronts.push(box)
    }
  }
  return fronts
}
