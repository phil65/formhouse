/** Houses first, each with a doorstep that joins the open ground there is. The lanes are what is left between them. */
import type { P2 } from '../../house/schema.js'
import { pointInPolygon } from '../../house/plan.js'
import { aheadOf, meet, onPlan } from '../box.js'
import { angleOf, chance, mm, pick, point, reach, towards, within } from '../dice.js'
import { nearestOn } from '../ground.js'
import type { Ask } from '../layout.js'
import { plotFrom } from '../plots.js'
import type { Box, Plot } from '../schema.js'
import { along, lengthOf, lengthsOf, metresAt, namesFrom, wayId } from '../ways.js'
import { SIDES } from '../water/words.js'
import { lanesBetween } from './gaps.js'
import { clearOf } from './plots.js'
import { reserve } from './sites.js'
import type { Streets } from './types.js'

const TRADES =
  'Coppersmiths Spice Dyers Weavers Tanners Lantern Saddlers Potters Bakers Slipper Perfume Carpet Candle Henna Silk Well Olive Date Fig Pomegranate Jasmine Swallow Cat Moon Basket Millers Scribes'
const NAMES = ['Row', 'Lane', 'Alley'].flatMap((what) => TRADES.split(' ').map((trade) => `${trade} ${what}`))

/** As many as a place may ask for, whatever it does ask for: so another house moves nothing. */
const HOUSES = 200
/** Half the width that stays free from door to door. */
const PASS = 1.15
/** So far before its door one stands on the ground a house brings along. */
const STEP = 1.5

/** Beside a house where so many didn't fit there is no room. */
const TRIES = 20
/** After so many steps without a house there is no more room. */
const IDLE = 60
/** From door to door, at most. */
const LONGEST = 32
/** The houses are looked up by squares of this size. */
const PATCH = 16

interface House extends Box {
  /** Where its front is, and which way one looks from there into it. */
  front: P2
  into: number
  /** The ground before it. */
  step: Box
  /** How deep that is. */
  lane: number
  /** How many stand in one line up to it. */
  row: number
  /** It leads the lane on round a corner. */
  opens?: boolean
  /** How often nothing would go beside it. */
  tries: number
  /** From the middle of the place. */
  far: number
}

type Line = readonly [P2, P2]

export const medinaNames = (names: string[]) => namesFrom(names, NAMES)

/** From one door to the next, round a corner where they don't look the same way. */
function between(a: House, b: House): Line[] {
  const [p, q] = [a, b].map(({ front, into }) => point(into, -STEP, front)) as [P2, P2]
  const [u, v] = [towards(a.into + 90), towards(b.into + 90)]
  const det = u[0] * v[1] - u[1] * v[0]
  if (Math.abs(det) < 0.5) return [[p, q]]
  const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / det
  const corner: P2 = [mm(p[0] + t * u[0]), mm(p[1] + t * u[1])]
  return [
    [p, corner],
    [corner, q],
  ]
}

const hits = (box: Box, [a, b]: Line, r: number) => {
  const half: P2 = [box.half[0] + r, box.half[1] + r]
  const ahead = aheadOf({ ...box, half }, a, [b[0] - a[0], b[1] - a[1]])
  return ahead !== undefined && ahead <= 1
}

export function medina({ seed, size, wished, room }: Ask, names: string[]): Streets {
  const roll = (who: string, low: number, high: number) => within([low, high], seed, 'medina', who)
  const wet = !!wished?.river
  const side = typeof wished?.sea === 'string' ? wished.sea : pick(SIDES, seed, 'flow')
  const turn = wet || wished?.sea ? -90 * SIDES.indexOf(side) : roll('turn', 0, 360)
  const [c, s] = towards(turn)
  const rotate = ([x, y]: P2): P2 => [mm(c * x - s * y), mm(s * x + c * y)]
  // With a river the place stays on one bank, and it ends before the beach.
  const isDry = ([x, y]: P2) => {
    const [ahead, left] = [x * c + y * s, y * c - x * s]
    return !(wet && ahead > 34) && !(wished?.sea && left > size / 2 - 60)
  }

  const [w, h] = [roll('length', 9, 15), roll('depth', 7, 11)]
  const square = [
    [-w, -h],
    [w + roll('taper', -4, 3), -h + roll('end', -2, 3)],
    [w, h],
    [-w + roll('lean', -3, 4), h + roll('head', -3, 2)],
  ].map((p) => rotate(p as P2))
  const chosen = medinaNames(names)
  const ways: Streets['ways'] = []
  const add = (line: P2[], wide: number, is: 'street' | 'lane' | 'alley') => {
    const name = chosen[ways.length]!
    ways.push({ id: wayId(name), name, line, wide, is })
  }

  // Before any house there are only the ways from the gates to the square, and the court beside one of them.
  const count = pick([3, 3, 4], seed, 'gates')
  // The river is in the east here, crossed by the first of them, and the sea in the north.
  const gates = wished?.sea
    ? [0, 180, 270]
    : wet
      ? [0, 130, 230]
      : Array.from({ length: count }, (_, i) => (i * 360) / count)
  for (const [i, to] of gates.entries()) {
    const angle = to + (wished?.sea || (wet && !i) ? 0 : roll('gate' + i, -1, 1) * (wet ? 12 : 24))
    const [x, y] = towards(angle)
    const start: P2 = [mm(x * (w - 1.5)), mm(y * (h - 1.5))]
    const line = [start]
    for (let n = 0; Math.max(...rotate(line.at(-1)!).map(Math.abs)) < size / 2 + 2 && n < 40; n++) {
      const sway =
        (i || !wet) && !wished?.sea ? roll(`sway ${i} ${n}`, 6, 24) * (n % 2 ? 1 : -1) : roll(`ford ${i} ${n}`, -7, 7)
      line.push(point(angle + sway * (n > 7 ? 0.3 : 1), roll(`leg ${i} ${n}`, 18, 42), line.at(-1)))
    }
    add(line.map(rotate).toReversed(), roll('wide' + i, 3.8, 4.8), 'street')
  }
  const streets: Streets = { open: [{ id: 'square', is: 'square', outline: square }], ways }
  reserve(streets, size, 'court', rotate([roll('court', -20, 20), h + 4]), isDry)

  const clear = clearOf(streets)
  const sites = streets.sites!
  // A lane of that name comes later.
  const ids = new Set(chosen.map(wayId))
  for (const site of sites) for (let n = 2; ids.has(site.id); n++) site.id = `court-${n}`
  const houses: House[] = []
  const paths: Line[] = []
  const [low, high] = room.row ?? room.wide

  function house(front: P2, into: number, wide: number, lane: number, open: number): House {
    const box = plotFrom(front, into, [wide, room.deep])
    // A neighbour that is turned a little may take a corner of it.
    const deep = lane / 2 - 0.3
    const step = { at: point(into, -deep, front), rotation: box.rotation, half: [0.4 * open, deep] as P2 }
    return { ...box, front, into, lane, row: 1, tries: 0, far: reach(...box.at), step }
  }

  const corner = size / 2 - 5
  const radius = reach(high / 2, room.deep / 2)
  const isNear = (a: P2, b: P2, r: number) => Math.abs(a[0] - b[0]) < r && Math.abs(a[1] - b[1]) < r
  const patches = new Map<number, House[]>()
  /** All houses with their middle in this square, and some more. */
  function around([x, y]: P2, r: number) {
    const found: House[] = []
    for (let i = Math.floor((x - r) / PATCH); i <= Math.floor((x + r) / PATCH); i++)
      for (let j = Math.floor((y - r) / PATCH); j <= Math.floor((y + r) / PATCH); j++)
        for (const one of patches.get(1000 * i + j) ?? []) found.push(one)
    return found
  }
  /** The houses around it, if there is room for it. */
  function fits(one: House): House[] | undefined {
    const [x, y] = onPlan(one, [0, one.half[1]])
    if (Math.max(Math.abs(x), Math.abs(y), ...one.at.map(Math.abs)) > corner - one.half[0] || !isDry([x, y])) return
    if (sites.some((site) => meet(one.step, site)) || !clear(one)) return
    const nearby = around(one.at, radius + 1.5 * room.deep)
    const off = ({ at }: Box) => reach(at[0] - one.at[0], at[1] - one.at[1])
    const least = Math.min(low, room.deep) / 2
    if (nearby.some((other) => off(other) < 2 * least)) return
    const houses = nearby.filter((other) => off(other) < 2 * radius + 4)
    if (houses.some((other) => meet(one, other, 0.01) || meet(one, other.step) || meet(one.step, other))) return
    const beside = LONGEST / 2 + radius + 2
    if (paths.some((line) => line.some((p) => isNear(p, one.at, beside)) && hits(one, line, PASS))) return
    return nearby
  }

  const door = ({ front, into }: House) => point(into, -STEP, front)
  /** Its doorstep has to join the open ground: that of a street, of the square, or before another door. */
  function join(one: House): Line[] | undefined {
    const own = door(one)
    if (pointInPolygon(own, square)) return [[own, own]]
    const houses = around(own, LONGEST + radius + 2)
    const walls = [one, ...houses, ...sites]
    const isFree = (path: Line[]) =>
      path.reduce((sum, line) => sum + lengthOf(line), 0) < LONGEST &&
      !path.some((line) => walls.some((box) => hits(box, line, PASS)))
    const street = edges.map(({ line }) => nearestOn(line, own)).reduce((p, q) => (q.far < p.far ? q : p))
    const doors = houses
      .map((other) => ({ other, far: reach(door(other)[0] - own[0], door(other)[1] - own[1]) }))
      .filter(({ far }) => far < 20)
      .sort((p, q) => p.far - q.far)
      .slice(0, 5)
    const all = [
      ...(street.far < 9 ? [[[own, street.at.map(mm)] as unknown as Line]] : []),
      ...doors.map(({ other }) => between(one, other)),
    ]
    return all.find(isFree)
  }

  /** At a street or the square, where there is open ground already. */
  const edges = [...ways, { line: [...square, square[0]!], wide: 0 }]
  function first(key: string, around: boolean, idle: number): House | undefined {
    const { line, wide } = around ? edges.at(-1)! : edges[Math.floor(chance(seed, key, 'edge') * edges.length)]!
    const m = within(
      [0, Math.min(lengthOf(line), 24 + 6 * Math.sqrt(houses.length) + 8 * Math.max(0, idle - 15))],
      seed,
      key,
      'at',
    )
    const at = wide ? lengthOf(line) - m : m % lengthOf(line)
    const [a, b] = [along(line, at - 3), along(line, at + 3)]
    if (!a || !b) return
    const into = angleOf([b[0] - a[0], b[1] - a[1]]) + (wide && chance(seed, key, 'side') < 0.5 ? 90 : -90)
    const front = point(into, wide / 2 + within([0.15, 0.7], seed, key, 'off'), along(line, at))
    return house(front, into, within([low, high], seed, key, 'wide'), 2.4, 3)
  }

  /** Beside another, across the lane, at its end or round the corner. */
  function next(host: House, key: string): House {
    const dice = (what: string, a: number, b: number) => within([a, b], seed, key, what)
    const wide = dice('wide', low, high)
    const lane = dice('lane', 2.75, 3.5)
    const hand = chance(seed, key, 'hand') < 0.5 ? 1 : -1
    const spot = (right: number, back: number) => onPlan({ at: host.front, rotation: host.rotation }, [right, back])
    const kind = chance(seed, key, 'kind')
    const bend = dice('bend', -2.5, 2.5)
    if (kind < 0.36) {
      const turn = host.row % 2 ? 0 : bend
      // Where the backs lean towards each other the fronts stand apart.
      const lean = Math.max(0, hand * towards(turn)[1]) * room.deep + (turn && 0.06)
      const beside = hand * (host.half[0] + wide / 2 + 0.015 + lean)
      const one = house(spot(beside, dice('back', -0.5, 0.5)).map(mm) as P2, host.into + turn, wide, host.lane, wide)
      return { ...one, row: host.row + 1 }
    }
    if (kind < 0.5)
      return house(
        spot(dice('along', -8, 8), 2 * (host.half[1] + room.deep / 2) + 0.02).map(mm) as P2,
        host.into + 180,
        wide,
        lane,
        wide,
      )
    if (kind < 0.68)
      return house(spot(dice('along', -7, 7), -host.lane).map(mm) as P2, host.into + 180 + bend, wide, host.lane, wide)
    const into = host.into - 90 * hand + bend
    const far = hand * host.half[0]
    // The one at the end shuts the lane, the one round the corner leads it on.
    if (kind < 0.78)
      return house(spot(far + hand * dice('end', 0.2, 2.6), -host.lane / 2).map(mm) as P2, into, wide, 2.8, 4)
    const back = wide / 2 - host.lane + dice('round', -0.2, 1)
    const one = house(
      spot(far + hand * lane, back * (chance(seed, key, 'way') < 0.7 ? 1 : -1)).map(mm) as P2,
      into,
      wide,
      lane,
      wide,
    )
    return { ...one, opens: true }
  }

  /** A wall it shares is good, a gap where nothing will ever fit is not. */
  function worth(one: House, houses: House[], key: string) {
    const [x, y] = one.half
    const sides = [[x, 0, 1, 0], [-x, 0, -1, 0], [0, y, 0, 1]] as const // prettier-ignore
    const walls = sides.map(([a, b, dx, dy]) => {
      const from = onPlan(one, [a, b]),
        ahead = onPlan(one, [a + dx, b + dy])
      const gap = Math.min(
        99,
        ...houses.map((box) => aheadOf(box, from, [ahead[0] - from[0], ahead[1] - from[1]]) ?? 99),
      )
      return gap < 0.8 ? 1 : gap < 4 ? 0 : gap < room.deep ? -0.8 : 0
    })
    const shared = houses.filter((other) => meet(one.step, other.step)).length
    return (
      9 * walls.reduce<number>((p, q) => p + q, 0) +
      4 * Math.min(2, shared) -
      2.5 * one.far +
      (one.opens ? 14 : 0) +
      8 * chance(seed, key, 'worth')
    )
  }
  // Where nothing fits any more it goes on further out.
  let idle = 0
  for (let n = 0; n < 440 && idle < IDLE && houses.length < HOUSES; n++) {
    let best: { one: House; path: Line[]; worth: number } | undefined
    // Where it closes itself in, all of them are asked again.
    if (houses.filter((one) => one.tries < TRIES).length < 6) for (const one of houses) one.tries = 0
    const near = houses
      .filter((one) => one.tries < TRIES)
      .sort((a, b) => a.far - b.far)
      .slice(0, 40)
    for (let k = 0; k < 18; k++) {
      const key = `house ${n} ${k}`
      const host = n < 8 || k < 1 ? undefined : near[Math.floor(chance(seed, key, 'host') ** 2 * near.length)]
      const one = host ? next(host, key) : first(key, n < 5, idle)
      if (!one || one.row > 4) continue
      const nearby = fits(one)
      if (!nearby) {
        if (host) host.tries++
        continue
      }
      const own = worth(one, nearby, key)
      if (best && own < best.worth) continue
      const path = join(one)
      if (path) best = { one, path, worth: own }
    }
    if (!best) {
      idle++
      continue
    }
    idle = 0
    houses.push(best.one)
    const [i, j] = best.one.at.map((v) => Math.floor(v / PATCH)) as [number, number]
    patches.set(1000 * i + j, [...(patches.get(1000 * i + j) ?? []), best.one])
    paths.push(...best.path)
  }

  for (const { line, wide } of lanesBetween(houses, paths, streets)) add(line, wide, wide < 2.6 ? 'alley' : 'lane')
  // What the lane couldn't get past after all makes way for it.
  const stays = clearOf(streets)
  return { ...streets, plots: numbered(houses.filter(stays), ways) }
}

/** Each at the way its front looks at, with a number along it. */
function numbered(houses: readonly House[], ways: Streets['ways']): Plot[] {
  const lengths = ways.map(({ line }) => lengthsOf(line))
  const found = houses.flatMap(({ at, rotation, half, front }) => {
    const near = ways
      .map((way, i) => ({ way, i, far: nearestOn(way.line, front).far }))
      .filter(({ way, far }) => far - way.wide / 2 < 2.8 && nearestOn(way.line, at).far > far)
      .sort((a, b) => a.far - a.way.wide / 2 - (b.far - b.way.wide / 2))[0]
    if (!near) return []
    const { way, i } = near
    const metres = metresAt(way.line, lengths[i]!, front).at
    const [a, b] = [along(way.line, Math.max(0, metres - 0.5))!, along(way.line, metres + 0.5) ?? way.line.at(-1)!]
    const left = (b[0] - a[0]) * (at[1] - a[1]) - (b[1] - a[1]) * (at[0] - a[0]) > 0
    return [{ side: `${way.id}-${left ? 'l' : 'r'}`, metres, plot: { way: way.id, at, rotation, half, height: 0 } }]
  })
  const counts = new Map<string, number>()
  return found
    .sort((a, b) => a.metres - b.metres)
    .map(({ side, plot }) => {
      const n = (counts.get(side) ?? 0) + 1
      counts.set(side, n)
      return { id: side + n, ...plot }
    })
}
