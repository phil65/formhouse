/** Fields beyond the houses: a few pieces of land in strips, along the nearest way, with hedges at some of their edges. */
import type { P2 } from '../../house/schema.js'
import type { Steps } from '../../steps.js'
import { aheadOf, corners, farFrom, meet, onPlan } from '../box.js'
import { chance, cm, mm, pick, towards, within } from '../dice.js'
import { nearestOn } from '../ground.js'
import type { Box, Field } from '../schema.js'
import { laneBoxes } from '../stand.js'
import { crossOf } from '../ways.js'
import { occupies } from '../regions.js'
import type { Site } from './site.js'

const MOST = 7
const TRIES = 90
/** From a field to its hedges. */
const HEDGE = 1.1
/** From a field to a way, to a plot, to another field and to the bank of water: hedges have room there, and before them the trees along a way. */
const OFF = { way: 3.4, plot: 2.5, field: 3, water: 2 }
/** How much higher one corner may be than another. */
const STEEPEST = 5
/** Trees that may go for a field. */
const FELLED = 2

/** Ripe corn, young corn, bare earth, meadow, rape, cabbages. */
export const CROPS: Field['strips'] = [
  { surface: 'grass:#d8bc72', high: 0.5 },
  { surface: 'grass:#a3b56a', high: 0.22 },
  { surface: 'sand:#8f7a5c', high: 0.07 },
  { surface: 'grass:#869f58', high: 0.12 },
  { surface: 'grass:#d5c768', high: 0.45 },
  { surface: 'sand:#7c6850', high: 0.07 },
]

export function* fieldsOf(site: Site): Steps<Field[]> {
  const { seed, size, ways, plots, square, water, city } = site.layout
  const found: (Field & { id: string })[] = []
  const { lots = [], walks = [], lanes = [] } = site.land.city?.outskirts ?? {}
  const belt: Box[] = [...lots, ...walks, ...lanes.flatMap(laneBoxes)]
  for (let i = 0; i < TRIES && found.length < MOST; i++) {
    yield
    const dice = (name: string) => chance(seed, 'field', i, name)
    const far = square.level + 22 + dice('far') * (size / 2 - square.level - 34)
    const [c, s] = towards(360 * dice('angle'))
    const at: P2 = [mm(c * far), mm(s * far)]
    // Its strips run away from the way it lies at.
    const near = ways.map(({ line }) => nearestOn(line, at)).reduce((least, one) => (one.far < least.far ? one : least))
    const to: P2 = [mm(at[0] - near.at[0]), mm(at[1] - near.at[1])]
    const rotation =
      cm((Math.atan2(to[1], to[0]) * 180) / Math.PI + 270 + within([-6, 6], seed, 'field', i, 'turn')) % 360
    const half: P2 = [within([12, 24], seed, 'field', i, 'wide'), within([10, 18], seed, 'field', i, 'deep')]
    const box: Box = { at, rotation, half }
    const around = corners(box)
    if (!around.every((p) => site.isInside(p, 3))) continue
    if (
      site.layout.streets?.sites?.some((one) => meet(one, box, OFF.plot)) ||
      (site.layout.streets && [at, ...around].some((p) => site.isPaved(p)))
    )
      continue
    if (site.meetsStreet({ ...box, half: [half[0] + HEDGE + 0.6, half[1] + HEDGE + 0.6] })) continue
    if (edgeOf(box).some((p) => site.offWays(p) < OFF.way)) continue
    if (site.layout.streets?.rails?.some((rail) => railMeetsBox(rail.line, box, (rail.gauge ?? 1.435) / 2 + 1.5)))
      continue
    if (site.layout.streets?.trees?.some((tree) => farFrom(box, tree.at) < 2.2)) continue
    if (water?.isNear(box, OFF.water) || city?.blocks.some((block) => meet(block, box, OFF.plot))) continue
    if (
      site.layout.free?.regions.some((region) =>
        occupies(region, { ...box, half: [box.half[0] + OFF.plot, box.half[1] + OFF.plot] }),
      )
    )
      continue
    if (
      plots.some((plot) => !plot.free && meet(plot, box, OFF.plot)) ||
      found.some((other) => meet(other, box, OFF.field))
    )
      continue
    if (belt.some((one) => meet(one, box, OFF.plot))) continue
    const heights = [at, ...around].map((p) => site.height(p))
    if (Math.max(...heights) - Math.min(...heights) > STEEPEST) continue
    if (site.trees.filter((tree) => farFrom(box, tree.at) < 1).length > FELLED) continue
    const count = Math.round((2 * half[0]) / within([6, 10], seed, 'field', i, 'strips'))
    const strips: Field['strips'] = []
    for (let k = 0; k < count; k++)
      strips.push(
        pick(
          CROPS.filter((crop) => crop !== strips.at(-1)),
          seed,
          'field',
          i,
          'crop',
          k,
        ),
      )
    const [w, d] = [half[0] + HEDGE, half[1] + HEDGE]
    const edges: P2[][] = [[[-w, d], [w, d]], [[-w, -d], [-w, d]], [[w, -d], [w, d]]] // prettier-ignore
    const hedges = edges
      .filter((_, k) => dice(`hedge ${k}`) < 0.6)
      .map((line) => line.map((p) => onPlan(box, p).map(mm) as P2))
    found.push({
      id: `field-${found.length + 1}`,
      ...box,
      strips,
      ...(hedges.length && { hedges }),
    })
  }
  return found
}

/** Points along the edges, close enough that no way gets between them. */
const edgeOf = (box: Box): P2[] => {
  const [w, d] = box.half
  const shares = Array.from({ length: 13 }, (_, i) => i / 6 - 1)
  return shares.flatMap((t) => [[t * w, -d], [t * w, d], [-w, t * d], [w, t * d]].map((p) => onPlan(box, p as P2))) // prettier-ignore
}

/** True when any rail vertex lies inside the buffered box or any rail segment crosses it. */
function railMeetsBox(line: readonly P2[], box: Box, railHalf: number): boolean {
  const padded: Box = {
    at: box.at,
    rotation: box.rotation,
    half: [box.half[0] + railHalf, box.half[1] + railHalf],
  }
  const edges = corners(padded)
  for (let i = 0; i < line.length; i++) {
    if (farFrom(box, line[i]!) < railHalf) return true
    if (i === 0) continue
    const a = line[i - 1]!
    const b = line[i]!
    const hit = aheadOf(padded, a, [b[0] - a[0], b[1] - a[1]])
    if (hit !== undefined && hit <= 1) return true
    for (let e = 0; e < 4; e++) {
      if (crossOf(a, b, edges[e]!, edges[(e + 1) % 4]!)) return true
    }
  }
  return false
}
