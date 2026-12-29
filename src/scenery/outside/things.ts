/** What stands by itself: on the square, and along the ways as far as there are houses. */
import type { P2 } from '../../house/schema.js'
import { farFrom } from '../box.js'
import { chance, cm, mm, pick, reach, towards, within } from '../dice.js'
import type { GroundKind } from '../kinds.js'
import { firstPlace, PLACES, TAKEN } from '../square.js'
import type { Tree, Way } from '../schema.js'
import { along } from '../ways.js'
import { signpost, squareLamp, wayLamp } from './ids.js'
import type { Site } from './site.js'
import type { Decided } from './words.js'

/** Something that is to stand there: which piece, and what that is asked for. */
export interface Wanted {
  id: string
  from: string
  at: P2
  /** At 0 its front is in the south. */
  rotation: number
  options?: Record<string, number | string | boolean>
  /** Things with the same one are alike. */
  seed: string
  /** What is written on it. */
  name?: string
  /** How high its foot is, where that isn't the ground. */
  height?: number
  /** Another file hears its options as well: it has to be as large as that. */
  isFitted?: true
}

export const point = (degrees: number, far: number, from: P2 = [0, 0]): P2 => {
  const [c, s] = towards(degrees)
  return [mm(from[0] + c * far), mm(from[1] + s * far)]
}
export const angleOf = ([x, y]: P2) => cm((Math.atan2(y, x) * 180) / Math.PI)
/** Turned so that its front looks this way, in degrees, east at 0. */
export const facing = (degrees: number) => cm((((degrees + 90) % 360) + 360) % 360)

const BENCHES = 3
/** From the middle of the square to its stalls, beside each other in a ring. */
const RING = 11.5
/** Between two lamps along a way, and how far they may be from their place to find room. */
const LAMPS = 24
const NEARBY = [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6]
/** From the edge of a way to the middle of what stands beside it. */
const BESIDE = 0.42
/** Between two trees of an avenue. */
const TREES = 9
const AWNINGS = ['#b8443a', '#3f7a6b', '#d19a35', '#4f6f9c', '#7d5a86']
const GOODS = ['fruit', 'bread', 'pots', 'flowers']

/** What stands in the middle, benches at it and under the old tree, and stalls where no way comes in. */
export function* onSquare(site: Site, words: Decided, ground: GroundKind): Generator<Wanted> {
  const { seed, ways, square } = site.layout
  const old = site.trees.find(({ at }) => reach(...at) < 6)
  // Beside the old tree, on the other side of the middle.
  const middle: P2 = old ? point(angleOf(old.at) + 180, 5.2) : [0, 0]
  const isWell = words.square === 'well'
  if (words.square !== 'none') {
    const wide = isWell ? 1.3 : 2.1
    site.take(middle, wide)
    const rotation = cm(360 * chance(seed, 'outside', 'middle'))
    yield {
      id: words.square,
      from: words.square,
      at: middle,
      rotation,
      seed: `${seed}`,
      options: ground === 'snow' && isWell ? { snow: true } : {},
    }
    // One under the tree and the others at the water, all with a view of something.
    const turn = 360 * chance(seed, 'outside', 'benches')
    let n = 0
    for (let i = 0; i < 12 && n < BENCHES; i++) {
      const angle = turn + i * 100
      const isUnder = old !== undefined && n === 0
      const at = isUnder ? point(angle, 1.5, old.at) : point(angle, wide + 1.7, middle)
      if (!site.isFree(at, isUnder ? 0.35 : 0.8)) continue
      site.take(at, 0.8)
      n++
      yield {
        id: `bench-${n}`,
        from: 'bench',
        at,
        rotation: facing(isUnder ? angle : angle + 180),
        seed: `${seed}`,
        options: { frame: 'wood' },
      }
    }
  }
  const taken = TAKEN.slice(0, ways.length)
  const free = Array.from({ length: PLACES }, (_, i) => i).filter((i) => !taken.includes(i))
  const first = Math.floor(chance(seed, 'outside', 'stalls') * free.length)
  let n = 0
  for (let i = 0; i < free.length && n < words.stalls; i++) {
    // Neighbours stand side by side.
    const angle = firstPlace(seed) + free[(first + i) % free.length]! * (360 / PLACES)
    const at = point(angle, Math.min(RING, square.radius - 5))
    if (!site.isFree(at, 1.5)) continue
    site.take(at, 1.6)
    n++
    const id = `stall-${n}`
    const accent = pick(AWNINGS, seed, 'awning', n)
    const goods = pick(ground === 'snow' ? GOODS.slice(0, 3) : GOODS, seed, 'goods', n)
    yield {
      id,
      from: 'stall',
      at,
      rotation: facing(angle + 180),
      seed: `${seed} ${id}`,
      options: { accent, goods, ...(ground === 'snow' && { snow: true }) },
    }
  }
}

/** A point beside a way, with the direction the way goes there. */
function beside(way: Way, metres: number, side: number, off: number): { at: P2; ahead: number } | undefined {
  const [a, b] = [along(way.line, metres - 0.5), along(way.line, metres + 0.5)]
  if (!a || !b) return undefined
  const ahead = angleOf([mm(b[0] - a[0]), mm(b[1] - a[1])])
  return { at: point(ahead + 90 * side, off, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), ahead }
}

/** An arm has room for the name. */
const longFor = (name: string) => Math.min(1.8, Math.max(0.9, Math.round(4 + name.length) / 10))

export function* signposts(site: Site): Generator<Wanted> {
  for (const way of site.layout.ways)
    for (const [metres, side] of [
      [2.5, 1],
      [2.5, -1],
      [4.5, 1],
      [4.5, -1],
    ] as const) {
      const spot = beside(way, metres, side, way.wide / 2 + 0.7)
      if (!spot || !site.isFree(spot.at, 0.25)) continue
      const long = longFor(way.name)
      // Its post stands there, and the arm goes out along the way.
      const at = point(spot.ahead, (long - 0.16) / 2, spot.at)
      if (!site.isFree(at, 0.1)) continue
      site.take(spot.at, 0.5)
      yield {
        id: signpost(way),
        from: 'signpost',
        at,
        rotation: cm((spot.ahead + 360) % 360),
        seed: way.id,
        name: way.name,
        options: { long },
      }
      break
    }
}

/** How far out along a way there are houses. */
function lastHouse(site: Site, way: Way): number {
  const own = site.arounds.filter(({ plot }) => plot.way === way.id)
  if (!own.length) return 0
  for (let metres = 0; ; metres += 4) {
    const p = along(way.line, metres)
    if (!p) return metres
    const ahead = along(way.line, metres + 1)
    // Past all of them: their fronts are behind whoever walks there.
    if (
      ahead &&
      own.every(
        ({ plot }) => (plot.at[0] - p[0]) * (ahead[0] - p[0]) + (plot.at[1] - p[1]) * (ahead[1] - p[1]) < -plot.half[0],
      )
    )
      return metres
  }
}

/** Every place for a lamp has its number, also where there is no room for one. */
export function* lamps(site: Site): Generator<Wanted> {
  const { seed, ways, square } = site.layout
  const lamp = (id: string, at: P2, rotation: number): Wanted => {
    site.take(at, 0.2)
    return { id, from: 'streetlamp', at, rotation, seed: `${seed}` }
  }
  for (let i = 0; i < PLACES / 2; i++) {
    const angle = firstPlace(seed) + (2 * i + 0.5) * (360 / PLACES)
    const at = point(angle, square.radius - 0.9)
    if (site.isFree(at, 0.2)) yield lamp(squareLamp(i + 1), at, facing(angle + 180))
  }
  for (const way of ways) {
    const end = lastHouse(site, way)
    const first = chance(seed, 'outside', 'lamps', way.id) < 0.5 ? 1 : -1
    for (let n = 1; ; n++) {
      const metres = 12 + (n - 1) * LAMPS
      if (metres > end) break
      const side = n % 2 ? first : -first
      const spots = [side, -side].flatMap((one) => NEARBY.map((by) => [one, metres + by] as const))
      for (const [one, far] of spots) {
        const spot = beside(way, far, one, way.wide / 2 + BESIDE)
        if (!spot || !site.isFree(spot.at, 0.16)) continue
        yield lamp(wayLamp(way, n), spot.at, facing(spot.ahead - 90 * one))
        break
      }
    }
  }
}

/** Trees of one kind on both sides of some ways, in pairs, where neither houses nor other trees are near. */
export function avenueOf(site: Site, { avenue, isAsked }: Decided): Tree[] {
  const { seed, ways, plots } = site.layout
  if (avenue === 'none') return []
  const chosen = isAsked ? ways : [pick(ways, seed, 'outside', 'avenue', 'way')]
  const found: Tree[] = []
  for (const way of chosen)
    for (let i = 0; ; i++) {
      const metres = 10 + i * TREES
      if (!along(way.line, metres)) break
      for (const side of [1, -1]) {
        const spot = beside(way, metres, side, way.wide / 2 + 0.55)
        if (!spot) continue
        const { at } = spot
        const size = within([0.82, 1], seed, 'avenue', way.id, i, side)
        const isFree =
          site.isFree(at, 0.3, 2) &&
          plots.every((plot) => farFrom(plot, at) > 0) &&
          [...site.trees, ...found].every((tree) => reach(tree.at[0] - at[0], tree.at[1] - at[1]) > 3)
        if (isFree)
          found.push({
            at,
            kind: avenue,
            size,
            rotation: cm(360 * chance(seed, 'avenue', way.id, i, side, 'turn')),
            way: way.id,
          })
      }
    }
  for (const { at, size } of found) site.take(at, 0.45 * size)
  return found
}
