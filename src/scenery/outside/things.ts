/** What stands by itself: on the square, and along the ways as far as there are houses. */
import { innerPoint, pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import type { PlacedThing } from '../layouts/types.js'
import { farFrom } from '../box.js'
import { angleOf, chance, cm, facing, mm, pick, point, reach, within } from '../dice.js'
import type { GroundKind } from '../kinds.js'
import { HABITS, isSpecies } from '../species.js'
import type { Tree, Way } from '../schema.js'
import { along, lengthOf, lengthsOf, metresAt } from '../ways.js'
import { signpost, squareLamp, wayLamp } from './ids.js'
import { type Site, trunkOf } from './site.js'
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
  /** What glows in it is only to be seen, and lights nothing around it. */
  isDim?: true
  /** Explicit `layout.things` entry, so piece and option faults report against its own path. */
  source?: PlacedThing
}

export const BENCHES = 3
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
  const { seed, square, paving, streets } = site.layout
  const originInPaving = !streets || pointInPolygon([0, 0], paving)
  const anchor: P2 = originInPaving ? [0, 0] : (innerPoint(paving).map(mm) as P2)
  const old = site.trees.find(({ at }) => reach(at[0] - anchor[0], at[1] - anchor[1]) < 6)
  // Beside the old tree, on the other side of the middle.
  const middle: P2 = old
    ? originInPaving
      ? point(angleOf(old.at) + 180, 5.2)
      : point(angleOf([old.at[0] - anchor[0], old.at[1] - anchor[1]]) + 180, 5.2, anchor)
    : anchor
  const isWell = words.square === 'well'
  if (
    words.square !== 'none' &&
    (!site.layout.streets || (site.isPaved(middle) && site.isFree(middle, isWell ? 1.3 : 2.1)))
  ) {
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
  const { stalls } = square
  const first = Math.floor(chance(seed, 'outside', 'stalls') * stalls.length)
  let n = 0
  for (let i = 0; i < stalls.length && n < words.stalls; i++) {
    // Neighbours stand side by side.
    const { at, rotation } = stalls[(first + i) % stalls.length]!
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
      rotation,
      seed: `${seed} ${id}`,
      options: { accent, goods, ...(ground === 'snow' && { snow: true }) },
    }
  }
}

/** A point beside a way, with the direction the way goes there. */
export function beside(way: Way, metres: number, side: number, off: number): { at: P2; ahead: number } | undefined {
  const [a, b] = [along(way.line, metres - 0.5), along(way.line, metres + 0.5)]
  if (!a || !b) return undefined
  const ahead = angleOf([mm(b[0] - a[0]), mm(b[1] - a[1])])
  return { at: point(ahead + 90 * side, off, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), ahead }
}

/** An arm has room for the name. */
const longFor = (name: string) => Math.min(1.8, Math.max(0.9, Math.round(4 + name.length) / 10))

export function* signposts(site: Site): Generator<Wanted> {
  for (const way of site.layout.ways)
    for (const [metres, side, off] of site.layout.signs(way)) {
      const spot = beside(way, metres, side, off)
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
        seed: `${site.layout.seed}`,
        name: way.name,
        options: { long },
      }
      break
    }
}

/** How far out along a way there are houses. */
function lastHouse(site: Site, way: Way): number {
  const own = site.arounds.filter(({ plot }) => plot.way === way.id)
  if (site.layout.free || way.is === 'footpath') return lengthOf(way.line)
  if (!own.length) return 0
  if (way.is) {
    const lengths = lengthsOf(way.line)
    return Math.max(...own.map(({ plot }) => metresAt(way.line, lengths, plot.at).at + plot.half[0] + 4))
  }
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

/** Where the houses along a way begin: at the square, or where it comes in from the edge. */
function firstHouse(site: Site, way: Way): number {
  if (!way.through && !way.is) return 0
  const all = lengthOf(way.line)
  return Math.max(0, all - lastHouse(site, { ...way, line: way.line.toReversed() }) - TREES)
}

/** Every place for a lamp has its number, also where there is no room for one. */
export function* lamps(site: Site): Generator<Wanted> {
  const { seed, ways, square } = site.layout
  const lamp = (id: string, at: P2, rotation: number): Wanted => {
    site.take(at, 0.2)
    return { id, from: 'streetlamp', at, rotation, seed: `${seed}` }
  }
  for (const [i, { at, rotation }] of square.lamps.entries())
    if (site.isFree(at, 0.2)) yield lamp(squareLamp(i + 1), at, rotation)
  for (const way of ways) {
    const [begin, end] = [firstHouse(site, way), lastHouse(site, way)]
    const first = chance(seed, 'outside', 'lamps', way.id) < 0.5 ? 1 : -1
    for (let n = 1; ; n++) {
      const metres = begin + 12 + (n - 1) * LAMPS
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
export function avenueOf(site: Site, { avenue, isAsked }: Decided, local = false): Tree[] {
  const { seed, ways, plots, lined } = site.layout
  if (avenue === 'none') return []
  // Palm already names a simple tree in older files.
  const shape: Pick<Tree, 'kind' | 'species'> = isSpecies(avenue)
    ? avenue === 'palm' && !local
      ? { kind: 'palm' }
      : { kind: 'round', species: avenue }
    : { kind: avenue }
  const chosen = isAsked ? ways : ways.filter(({ id }) => lined.includes(id))
  const found: Tree[] = []
  for (const way of chosen) {
    if (way.is === 'footpath') continue
    const high = site.layout.streets?.frontage === 'garden' && way.is === 'street'
    const [begin, end] = [firstHouse(site, way), way.through || way.is ? lastHouse(site, way) : Infinity]
    for (let i = 0; ; i++) {
      const metres = begin + 10 + i * TREES
      if (metres > end || !along(way.line, metres)) break
      for (const side of [1, -1]) {
        const size = within(high ? [1.12, 1.38] : [0.82, 1], seed, 'avenue', way.id, i, side)
        const trunk = shape.species ? HABITS[shape.species].trunk * size * 1.25 : 0
        const spot = beside(way, metres, side, way.wide / 2 + Math.max(high ? 0.92 : 0.55, trunk + 0.25))
        if (!spot) continue
        const { at } = spot
        if (high && site.isPaved(at)) continue
        const isFree =
          site.isFree(at, Math.max(high ? 0.48 : 0.3, trunk), 2) &&
          plots.every((plot) => plot.free || farFrom(plot, at) > 0) &&
          [...site.trees, ...found].every((tree) => reach(tree.at[0] - at[0], tree.at[1] - at[1]) > 3)
        if (isFree)
          found.push({
            at,
            ...shape,
            size,
            rotation: cm(360 * chance(seed, 'avenue', way.id, i, side, 'turn')),
            way: way.id,
          })
      }
    }
  }
  for (const tree of found) site.take(tree.at, trunkOf(tree))
  return found
}
