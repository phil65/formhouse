/** What there is at the water: bridges and jetties, which the layout has already, and boats. */
import type { P2 } from '../../house/schema.js'
import { pointInPolygon } from '../../house/plan.js'
import { corners, meet, onPlan } from '../box.js'
import { angleOf, chance, cm, facing, mm, pick, point, reach, within } from '../dice.js'
import { nearestOn } from '../ground.js'
import type { Box, Deck, Grown, Water } from '../schema.js'
import type { Site } from './site.js'
import type { Wanted } from './things.js'

/** From where one walks on a bridge or a jetty to the foot of its posts: they stand in the bed below. */
const POSTS = { bridge: 2.7, jetty: 2.6 }
/** So deep a boat lies in the water, and so far a drawn-up one sinks into the sand. */
const DRAUGHT = 0.16
const SUNK = 0.05
const HULLS = ['#e9e3d3', '#dfe6e4', '#8fb0b8', '#b8523f', '#5f7f8c', '#d9c48f']
const EDGES = ['#4f6f7c', '#b8443a', '#3f7a6b', '#d19a35']
/** Metres a boat needs to each side. */
const BOAT = 2.2

/** The pieces that stand for them, as long and as wide as they are. */
export const overWater = (
  { seed, ground, city, water }: Grown,
  decks: readonly Deck[],
  from: 'bridge' | 'jetty',
): Wanted[] =>
  decks.map(({ id, at, rotation, half, height, rise, water: over }) => {
    const high = POSTS[from]
    // Sand has no stones for one.
    const stuffs =
      city || water?.waters.some((w) => w.id === over && w.kind === 'canal')
        ? ['stone']
        : ground.kind === 'beach'
          ? ['wood']
          : ['wood', 'stone', 'stone']
    const size = { long: cm(2 * half[0]), wide: cm(2 * half[1]), high }
    // All bridges of a place are alike.
    const stuff = pick(stuffs, seed, 'outside', 'bridge')
    return {
      id,
      from,
      at,
      rotation,
      seed: `${seed}`,
      options: from === 'bridge' ? { ...size, rise, stuff } : size,
      height: mm(height - high),
      isFitted: true,
    }
  })

/** The point of a shore that is nearest to another one, with the direction to the water in degrees. */
function shoreAt({ outline }: Water, p: P2): { at: P2; to: number } {
  const { at } = nearestOn([...outline, outline[0]!], p)
  return { at, to: angleOf([mm(at[0] - p[0]), mm(at[1] - p[1])]) }
}

export function* boats(site: Site, jetties: readonly Deck[]): Generator<Wanted> {
  const { water: basin, seed } = site.layout
  const { waters = [] } = site.land.water ?? {}
  if (!basin) return
  let n = 0
  const boat = (at: P2, rotation: number, height: number): Wanted => {
    site.take(at, BOAT)
    const id = `rowboat-${++n}`
    return {
      id,
      from: 'rowboat',
      at,
      rotation: cm((rotation + 360) % 360),
      seed: `${seed} ${id}`,
      options: { hull: pick(HULLS, seed, id, 'hull'), accent: pick(EDGES, seed, id, 'edge') },
      height: mm(height),
    }
  }
  // The straight part of a quay between two bridges is a berth. Keep a fairway through the middle.
  const occupied: Box[] = [...basin.bridges, ...jetties]
  let barges = 0
  for (const water of waters) {
    if (water.kind !== 'canal') continue
    const { outline, level } = water
    for (const [i, a] of outline.entries()) {
      if (i === outline.length / 2 - 1 || i === outline.length - 1) continue
      const b = outline[i + 1]!
      const angle = angleOf([b[0] - a[0], b[1] - a[1]])
      const length = reach(b[0] - a[0], b[1] - a[1])
      for (let m = 9; m < length - 5; m += 17) {
        const key = [seed, water.id, i, m]
        if (chance(...key, 'berth') > 0.63) continue
        const large = water.wide![0]! >= 8 && chance(...key, 'cabin') < 0.44
        const at = point(angle + 90, large ? 1.46 : 1.04, point(angle, m, a))
        if (!site.isInside(at, 6) || reach(...at) > site.layout.size * 0.36) continue
        const rotation = facing(angle + (chance(...key, 'bow') < 0.5 ? 0 : 180))
        const berth: Box = { at, rotation, half: large ? [1.2, 4.6] : [0.87, 2.1] }
        if (occupied.some((box) => meet(berth, box, 1)) || !corners(berth).every((p) => pointInPolygon(p, outline)))
          continue
        const bank = point(angle - 90, 0.2, point(angle, m, a))
        if (basin.isWet(bank)) continue
        occupied.push(berth)
        if (large) {
          const id = 'barge-' + ++barges
          yield {
            id,
            from: 'barge',
            at,
            rotation,
            seed: String(seed),
            height: mm(level - 0.38),
            options: {
              hull: pick(['#223c48', '#294543', '#602f2f', '#28304c'], ...key, 'hull'),
              accent: pick(EDGES, ...key, 'paint'),
            },
          }
        } else yield boat(at, rotation, level - DRAUGHT)
      }
    }
  }
  const sea = waters.find(({ kind }) => kind === 'sea')
  for (const jetty of sea ? jetties : []) {
    // One on each side of its end, or only one.
    const first = chance(seed, 'boat', jetty.id, 'side') < 0.5 ? 1 : -1
    const sides = chance(seed, 'boat', jetty.id, 'two') < 0.5 ? [first] : [first, -first]
    for (const [i, side] of sides.entries()) {
      const at = onPlan(jetty, [jetty.half[0] - 4 - 4.6 * i, side * (jetty.half[1] + 1)]).map(mm) as P2
      yield boat(at, jetty.rotation - 90 + within([-4, 4], seed, 'boat', jetty.id, side), sea!.level - DRAUGHT)
    }
  }
  // Drawn up on the beach where the village is nearest, side by side, unless there is a jetty.
  const beach = sea && shoreAt(sea, [0, 0])
  if (beach && !jetties.some(({ at }) => reach(at[0] - beach.at[0], at[1] - beach.at[1]) < 70)) {
    const { at: shore, to } = beach
    const count = 2 + Math.floor(2 * chance(seed, 'boat', 'beach'))
    for (let i = 0; i < count; i++) {
      const along = (i - (count - 1) / 2) * 4.6 + within([-0.6, 0.6], seed, 'boat', i, 'along')
      const at = point(to + 180, within([4.4, 6.2], seed, 'boat', i, 'up'), point(to + 90, along, shore))
      // A river may flow into the sea there.
      if (!site.isInside(at, 3) || [0, 90, 180, 270].some((side) => basin.isWet(point(side, BOAT, at)))) continue
      yield boat(at, facing(to + within([-14, 14], seed, 'boat', i, 'turn')), site.height(at) - SUNK)
    }
  }
  for (const lake of waters.filter(({ kind, frozen }) => kind === 'lake' && !frozen)) {
    // Its bow lies at the shore, on the side one comes from.
    const near = site.layout.ways.map(({ line }) => nearestOn(line, lake.outline[0]!).at)
    const from = [...near, [0, 0] as P2].reduce((a, b) => (offShore(lake, b) < offShore(lake, a) ? b : a))
    const { at: shore, to } = shoreAt(lake, from)
    const at = point(to, 2, shore)
    yield boat(at, facing(to + 180 + within([-18, 18], seed, 'boat', 'lake')), lake.level - DRAUGHT)
  }
}
const offShore = (lake: Water, p: P2) => {
  const { at } = shoreAt(lake, p)
  return reach(at[0] - p[0], at[1] - p[1])
}
