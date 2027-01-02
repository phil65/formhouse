/** How high one stands in a place, and what lies over its ground: `src/build/scenery/land.ts` draws it by these numbers. */
import { pointInPolygon } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { regionAt, isGraded } from './grades.js'
import { heightAt, nearestOn } from './ground.js'
import { farFrom, seenFrom } from './box.js'
import { reach, smooth } from './dice.js'
import type { Box, City, Deck, Grown, Outskirts, Way } from './schema.js'
import { isRoad, levelOf, pavingAt } from './paved.js'
import { QUAY } from './water/body.js'

/** Metres above the ground: a way, and the square over the ways that begin in it. */
export const WAY = 0.06
export const SQUARE = 0.1
/** A way is level so far to each side, as a share of its width; from there its edge goes down into the ground. */
export const LEVEL = 0.48
export const EDGE = { share: 0.57, up: -0.35 }

/** In a city the ways lie so much lower: people walk beside them as high as their front doors, with a kerb before them. */
const KERB = 0.14
/** Beyond the last houses a way comes up over so many metres. */
export const RAMP = 9

export const drawnWidth = ({ paths }: Pick<Grown, 'paths'>, way: Way) =>
  paths?.includes(way.id) ? Math.min(1.45, way.wide) : way.wide

/** Whether a piece of a way is on one of its bridges. */
export function overBridge({ water }: Grown, way: Way): (a: P2, b: P2) => boolean {
  const decks = (water?.bridges ?? []).filter((deck) => deck.way === way.id)
  return (a, b) => decks.some((deck) => farFrom(deck, a) + farFrom(deck, b) === 0)
}

/** Internal lines may have coincident samples. Keep each height with its point. */
export function distinctWay(way: Way): Way {
  const { line, levels } = way
  const keep = (i: number) => !i || line[i]![0] !== line[i - 1]![0] || line[i]![1] !== line[i - 1]![1]
  if (line.every((_, i) => keep(i))) return way
  return { ...way, line: line.filter((_, i) => keep(i)), ...(levels && { levels: levels.filter((_, i) => keep(i)) }) }
}

/** The line of a way as it is drawn: beyond the edge of the ground it goes straight on, as far as the haze, if it goes there. */
export function drawnLine(way: Way): P2[] {
  const { line, until, through, is } = distinctWay(way)
  if (line.length < 2) return line
  const beyond = (before: P2, last: P2): P2 => {
    const on = is ? 280 / reach(last[0] - before[0], last[1] - before[1]) : 40
    return [last[0] + (last[0] - before[0]) * on, last[1] + (last[1] - before[1]) * on]
  }
  return [
    ...(through ? [beyond(line[1]!, line[0]!)] : []),
    ...line,
    ...(until ? [] : [beyond(line.at(-2)!, line.at(-1)!)]),
  ]
}

/** So far over the ground are a lane and what is paved beyond the last ways of a city. A lane ends below the edge of a way. */
export const LANE = 0.045
export const PAVED = 0.07

/** The pieces of a lane, which runs from south to north or from west to east: at a corner the first one goes on to the outer edge, and the second one begins there. */
export const laneBoxes = ({ line, wide }: Outskirts['lanes'][number]): Box[] =>
  line.slice(1).map((b, i): Box => {
    const a = line[i]!
    const to = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])] as P2
    const [skip, more] = [i ? wide / 2 : 0, i < line.length - 2 ? wide / 2 : 0]
    const [from, end] = [a.map((n, k) => n + to[k]! * skip), b.map((n, k) => n + to[k]! * more)] as [P2, P2]
    const half = (k: 0 | 1) => (to[k] ? Math.abs(end[k] - from[k]) / 2 : wide / 2)
    return { at: [(from[0] + end[0]) / 2, (from[1] + end[1]) / 2], rotation: 0, half: [half(0), half(1)] }
  })

/** The same at a point of the plan, or nothing where neither of them is. */
function pavedAt({ outskirts }: City, p: P2): number | undefined {
  if (outskirts?.lots.some(({ paved = [] }) => paved.some((box) => farFrom(box, p) === 0))) return PAVED
  if (outskirts?.walks.some((box) => farFrom(box, p) === 0)) return WAY
  return outskirts?.lanes.some((lane) => laneBoxes(lane).some((box) => farFrom(box, p) === 0)) ? LANE : undefined
}

/** How far a point is beyond the pavements of a city; less than 0 within. */
export const outOf = ({ bounds: [west, south, east, north] }: City, [x, y]: P2): number =>
  Math.max(west - x, x - east, south - y, y - north)

/** How much higher than the ground a way is there. */
export const wayUp = ({ city }: Pick<Grown, 'city'>, p: P2): number =>
  city ? WAY - KERB * (1 - smooth((outOf(city, p) + RAMP) / RAMP)) : WAY

/** Whether a point is on the pavement beside the ways of a city. */
export const isWalk = ({ blocks }: City, [x, y]: P2): boolean =>
  blocks.some(({ at, half, walk }) => {
    const least = Math.min(half[0] - Math.abs(x - at[0]), half[1] - Math.abs(y - at[1]))
    return least >= 0 && least <= walk
  })

/** How high a bridge or a jetty is at a point of the plan, or nothing beside it. */
export function deckAt(deck: Deck, p: P2): number | undefined {
  const { half, height, rise } = deck
  const [along, aside] = seenFrom(deck, p)
  if (Math.abs(along) > half[0] || Math.abs(aside) > half[1]) return undefined
  const share = along / half[0]
  return height + rise * (1 - share * share)
}

export const rootAt = (grown: Grown, p: P2) => (pavingAt(grown.paving, p) ? standAt(grown, p) : heightAt(grown, p))

/** How deep the water is at a point of the plan: 0 on land. Under a bridge there is water as well. */
export function depthAt(grown: Pick<Grown, 'ground' | 'seed' | 'ways' | 'water'>, p: P2): number {
  // All of it is as high, and nothing else of the ground lies as low.
  const [first] = grown.water?.waters ?? []
  return first ? Math.max(0, first.level - heightAt(grown, p)) : 0
}

/**
 * How high one stands at a point of the plan: on the square, on a bridge or a jetty, on ice, on a way or beside it, or else on the ground,
 * which in water is its bed. Houses, their steps and terraces and all that stands around are not in it.
 */
export function standAt(
  grown: Pick<
    Grown,
    'ground' | 'seed' | 'square' | 'ways' | 'water' | 'city' | 'layout' | 'fronts' | 'paths' | 'regions' | 'paving'
  >,
  p: P2,
): number {
  const region = regionAt(grown.regions, p)
  if (region) return region.height
  const { waters = [], bridges = [], jetties = [] } = grown.water ?? {}
  for (const deck of [...bridges, ...jetties]) {
    const height = deckAt(deck, p)
    if (height !== undefined) return height
  }
  let quay = -Infinity
  for (const water of waters) {
    if (water.kind !== 'canal') continue
    if (pointInPolygon(p, water.outline)) return heightAt(grown, p)
    const far = nearestOn([...water.outline, water.outline[0]!], p).far
    if (far <= QUAY.lip) quay = QUAY.cap
    else if (far <= QUAY.wide) quay = Math.max(quay, QUAY.height)
  }
  if (quay === QUAY.cap || (grown.paving && quay !== -Infinity)) return Math.max(quay, heightAt(grown, p))
  // The square is level, and so is the ground below it.
  if (grown.layout?.open.some(({ is, outline }) => is !== 'green' && pointInPolygon(p, outline)))
    return heightAt(grown, p) + SQUARE
  if (pointInPolygon(p, grown.square)) return Math.max(heightAt(grown, p), SQUARE)
  const piece = pavingAt(grown.paving, p)
  if (piece) return levelOf(piece, p)
  const ground = heightAt(grown, p)
  if (grown.fronts?.some((box) => farFrom(box, p) === 0)) return ground + PAVED
  if (grown.city && isWalk(grown.city, p)) return ground + WAY
  const paved = grown.city && outOf(grown.city, p) > -RAMP ? pavedAt(grown.city, p) : undefined
  if (paved !== undefined) return ground + paved
  const ways = grown.paving ? grown.ways.filter((way) => !isRoad(grown, way)) : grown.ways
  const share = Math.min(...ways.map((way) => nearestOn(drawnLine(way), p).far / drawnWidth(grown, way)))
  const up = wayUp(grown, p)
  const over =
    share <= (isGraded(grown.ways) ? 0.5 : LEVEL)
      ? up
      : Math.max(0, up + ((EDGE.up - up) * (share - LEVEL)) / (EDGE.share - LEVEL))
  const ice = waters.find(({ frozen, level, outline }) => frozen && ground < level && pointInPolygon(p, outline))
  return ice ? ice.level : Math.max(quay, ground + over)
}
