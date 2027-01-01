/** The water of a place: where it goes, how the ground makes room for it, and how the ways get over it. */
import { pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { keyOf } from '../layouts/network.js'
import type { Core } from '../box.js'
import { chance, mm, pick, reach, smooth, towards, within } from '../dice.js'
import { isGraded } from '../grades.js'
import { type Heights, nearestOn } from '../ground.js'
import { inWater, occupies } from '../regions.js'
import type { Box, Deck, Plot, Region, Water, Way } from '../schema.js'
import { type Body, isTooNear, LEVEL, TOWARDS } from './body.js'
import { type Brook, overIt, samplesOf, toShore } from './crossings.js'
import { lakeAt, WIDEST } from './lake.js'
import { type Course, riverAt } from './river.js'
import { seaAt } from './sea.js'
import { SIDES, type WaterKind, type Wished } from './words.js'

/** The water of a place, as its layout knows it. */
export interface Basin {
  /** Ways with no room to land a bridge on both sides of a canal. */
  badCrossings?: { id: string; other: string }[]
  waters: Omit<Water, 'surface'>[]
  /** The ways as they are with it, and what goes on over it. */
  ways: Way[]
  bridges: Deck[]
  jetties: Deck[]
  /** The hills with the beds of all water in them. */
  hills: Heights
  /** So far one is from where nothing can stand any more; less than 0 there. */
  off: (p: P2) => number
  /** Whether this comes nearer to water than that, and so much more. */
  isNear: (box: Box, more: number, quay?: number) => boolean
  /** Whether water is there, or its bank, which no way makes level. */
  isBank: (p: P2) => boolean
  isWet: (p: P2) => boolean
}

export interface Land {
  seed: number
  size: number
  hills: Heights
  /** How high they are at most. */
  high: number
  ways: Way[]
  /** Those there are without any water. */
  plots: Plot[]
  regions?: Region[]
  /** What it goes around. */
  core: Core
  network?: boolean
  drawn?: boolean
}

/** So far beside its bank the land is level: ways come onto a bridge there. */
const FLAT = 3
/** Metres over which hills begin beside water: higher ones further away. */
const slopeOf = (high: number) => Math.min(50, 8 + 2.5 * high)
/** Lakes are tried in so many spots; beside a place with corners fewer of them are any good. */
const SPOTS = { round: 48, square: 300 }
/** A river without a bridge is worth less than one that takes so many plots more. */
const BRIDGE = 6

const least = <T>(all: readonly T[], cost: (one: T) => number): T | undefined => {
  let [best, lowest]: [T | undefined, number] = [undefined, Infinity]
  for (const one of all) {
    const own = cost(one)
    if (own < lowest) [best, lowest] = [one, own]
  }
  return best
}

/** A beach can take the road beyond the last junction. */
function lastJunction(ways: Way[], [x, y]: P2) {
  const seen = new Set<string>()
  let last = 0
  for (const { line, through, until } of ways)
    for (const [i, p] of line.entries()) {
      const key = keyOf(p)
      if ((!i && !through) || (i === line.length - 1 && until) || seen.has(key))
        last = Math.max(last, x * p[0] + y * p[1])
      seen.add(key)
    }
  return last
}

/** All water that is wished for, and what there is no room for. */
export function basinOf(wished: Wished, land: Land): { basin?: Basin; missing: WaterKind[] } {
  const { seed, size, plots, core } = land
  const place = { seed, size, core }
  /** The least it goes out: nearer there is no room for anything. */
  const ring = Math.min(...Object.values(TOWARDS).map((to) => core.out(to)))
  let { ways } = land
  const lost = (body: Body) =>
    land.regions?.some((region) => inWater(region, body.water.outline))
      ? Infinity
      : plots.filter((plot) => isTooNear(body, plot, 4)).length
  const dice = (...who: (string | number)[]) => chance(seed, 'water', ...who)
  const bodies: Body[] = []
  const missing: WaterKind[] = []

  const flow = typeof wished.sea === 'string' ? wished.sea : pick(SIDES, seed, 'flow')
  let sea: Body | undefined
  if (wished.sea) {
    const sides = land.network ? [flow] : wished.sea === true ? SIDES : [wished.sea]
    const all = sides.flatMap((side) => {
      if (!land.network) return seaAt(side, place) ?? []
      const to = TOWARDS[side]
      // A low road with a bridge must cross the river before it reaches the beach.
      const gate = isGraded(ways) && wished.river ? ways[0]!.line[0] : undefined
      const last = Math.max(core.out(to), lastJunction(ways, to), gate ? gate[0] * to[0] + gate[1] * to[1] + 16 : 0)
      return seaAt(side, { ...place, core: { ...core, out: () => last } }) ?? []
    })
    // Of two that cost the same the seed takes one.
    sea = least(all, (body) => lost(body) + 0.5 * dice('side', body.water.side!))
    if (!sea) missing.push('sea')
    else bodies.push(sea)
  }
  const jetties: Deck[] = []
  if (sea) {
    const shore = sea
    const { side } = shore.water
    const ends = ways.map((way) => toShore(way, shore, TOWARDS[side!], land.drawn))
    ways = ends.map(({ way }) => way)
    jetties.push(...ends.flatMap((end) => end.jetties))
  }

  let brook: { body: Body; over: Brook } | undefined
  if (wished.river) {
    const name = wished.river === true ? undefined : wished.river.trim()
    const flows = sea ? [sea.water.side!] : SIDES
    const courses = flows.flatMap((side) =>
      ([1, -1] as const).flatMap((hand) => [0, 1, 2, 3].map((n): Course => ({ to: TOWARDS[side], hand, n }))),
    )
    const steps = samplesOf(ways)
    const choices = land.network
      ? courses
          .filter((course) => course.to === TOWARDS[flow] && course.hand === -1)
          .map((course) => ({ ...course, span: 21 }))
      : courses
    const all = choices.flatMap((course) => {
      const body = riverAt(course, name, place, sea)
      const over = body && overIt(ways, body, steps, sea, jetties)
      return over && !over.bridges.some((deck) => land.regions?.some((r) => occupies(r, deck)))
        ? [{ body: body!, over, roll: dice('course', ...course.to, course.hand, course.n) }]
        : []
    })
    brook = least(all, ({ body, over, roll }) => lost(body) + (over.bridges.length ? 0 : BRIDGE) + roll)
    if (!brook) missing.push('river')
    else {
      bodies.push(brook.body)
      ways = brook.over.ways
    }
  }

  if (wished.lake) {
    const name = wished.lake === true ? undefined : wished.lake.trim()
    const spots = Array.from({ length: core.isRound ? SPOTS.round : SPOTS.square }, (_, i) => {
      const [c, s] = towards(360 * dice('lake', i, 'angle'))
      const wide = within([12.5, 20], seed, 'lake', i, 'wide')
      const far = within([ring + wide * WIDEST + 6, Math.max(ring + 30, size / 2)], seed, 'lake', i, 'far')
      return { at: [mm(c * far), mm(s * far)] as P2, wide }
    })
    const free = spots.filter(({ at, wide }) => {
      const own = wide * WIDEST
      return (
        core.off(at) > own + 5 &&
        Math.max(...at.map(Math.abs)) + own + 8 < size / 2 &&
        ways.every(({ line }) => nearestOn(line, at).far > own + 9) &&
        bodies.every((body) => body.into(at) < -own - (body === sea ? 18 : 12))
      )
    })
    const lake = least(
      free.map(({ at, wide }) => ({ at, body: lakeAt(at, wide, name, seed) })),
      ({ at, body }) => lost(body) + reach(...at) / 40,
    )
    if (!lake) missing.push('lake')
    else bodies.push(lake.body)
  }

  if (!bodies.length) return { missing }
  const { hills, high } = land
  const slope = slopeOf(high)
  const waters = bodies.map(({ water }) => ({ ...water, level: LEVEL }))
  return {
    missing,
    basin: {
      waters,
      ways,
      bridges: brook?.over.bridges ?? [],
      jetties,
      hills: (p) => {
        let [share, cut] = [1, 0]
        for (const body of bodies) {
          if (body.nearBank && !body.nearBank(p, FLAT + slope)) continue
          const into = body.into(p)
          share *= smooth((-into - body.bank - FLAT) / slope)
          cut = Math.min(cut, body.cut(into))
        }
        return mm((share && hills(p) * share) + cut)
      },
      off: (p) => Math.min(...bodies.map((body) => -body.into(p) - body.clear)),
      isNear: (box, more) => bodies.some((body) => isTooNear(body, box, more)),
      // A beach is so gentle that a way may go down on it.
      isBank: (p) =>
        bodies.some(
          (body) => (!body.nearBank || body.nearBank(p, 0)) && body.into(p) > (body === sea ? -2 : -body.bank),
        ),
      isWet: (p) => waters.some(({ outline }) => pointInPolygon(p, outline)),
    },
  }
}
