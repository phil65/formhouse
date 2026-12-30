/** A green at the head of a lane, on high ground or overlooking the water. */
import type { P2 } from '../../house/schema.js'
import { corners, onPlan } from '../box.js'
import { angleOf, mm, point, reach } from '../dice.js'
import { gradeOf } from '../grades.js'
import { nearestOn } from '../ground.js'
import type { Lie } from '../layout.js'
import { plotFrom } from '../plots.js'
import type { Plot, Scenery } from '../schema.js'
import { DEEP, WIDE } from '../style.js'
import { banksOf } from '../water/canals.js'
import { along, lengthOf } from '../ways.js'
import { clearOf } from './plots.js'
import type { Streets } from './types.js'

const GREENS = ['axis', 'hilltop', 'quay', 'green', 'court'] as const
type Spot = (typeof GREENS)[number]
export const isGreen = (is: string) => GREENS.some((kind) => kind === is)

/** Face a way near the desired point. Even the smaller lawn has room for a mill's sails and a station platform. */
export function reserve(
  streets: Streets,
  size: number,
  is: Spot,
  aim: P2,
  inside: (p: P2) => boolean = () => true,
): Streets {
  const { ways, canals } = streets
  const clear = clearOf(
    streets,
    canals?.map((canal) => banksOf({ ...canal, wide: canal.wide + 3 })),
  )
  const sites = (streets.sites ??= [])
  let id: string = is
  for (let n = 2; ways.some((way) => way.id === id); n++) id = `${is}-${n}`
  const fronts = []
  for (const way of ways) {
    const { line, wide, is: kind } = way
    if (kind === 'stairs') continue
    const height = way.levels && gradeOf(way)
    const length = lengthOf(line)
    for (let m = 5; m <= length - 5; m += size < 120 ? 1 : 4) {
      const centre = along(line, m)!
      const a = along(line, m - 5)!,
        b = along(line, m + 5) ?? line.at(-1)!
      const angle = angleOf([b[0] - a[0], b[1] - a[1]])
      const level = height ? height(centre) : 0
      for (const side of [-1, 1]) {
        const into = angle + side * 90
        const at = point(into, wide / 2 + (size < 120 ? 0.6 : 1.4), centre)
        const far = reach(at[0] - aim[0], at[1] - aim[1]) - 8 * level
        fronts.push({ at, into, far })
      }
    }
  }
  fronts.sort((a, b) => a.far - b.far)
  for (const { at, into } of fronts) {
    for (const [wide, deep] of [
      [20, 20],
      [18, 12],
    ] as const) {
      const site = plotFrom(at, into, [wide, deep])
      if (corners(site).some((p) => Math.max(...p.map(Math.abs)) >= size / 2 - 0.5 || !inside(p))) continue
      if (!clear(site)) continue
      sites.push({ id, is, ...site })
      return streets
    }
  }
  return streets
}

/**
 * The sites with a building, as plots of their own: `landmark` is for the first, `changes` by its id for each. What nobody
 * says a word about stays a park. A plot is as large as the site, up to what a style knows, with the same front.
 */
export function landmarksOn(
  { sites = [] }: Streets,
  { landmark, changes = {} }: Pick<Scenery, 'landmark' | 'changes'>,
  { ways, hills }: Pick<Lie, 'ways' | 'hills'>,
): Plot[] {
  return sites
    .filter(({ is }) => isGreen(is))
    .flatMap((site, i): Plot[] => {
      const { id, is, rotation } = site
      const change = Object.hasOwn(changes, id) ? changes[id]! : {}
      if (change === 'none' || !(change.from ?? change.house ?? (i ? undefined : landmark))) return []
      const half = [Math.min(site.half[0], WIDE[1] / 2), Math.min(site.half[1], DEEP[1] / 2)] as P2
      if (half[0] < WIDE[0] / 2 || half[1] < DEEP[0] / 2) return []
      const front = onPlan(site, [0, -site.half[1]])
      const roads = ways.filter((way) => way.is !== 'stairs')
      const [way] = roads
        .map((one) => ({ ...one, far: nearestOn(one.line, front).far - one.wide / 2 }))
        .sort((a, b) => a.far - b.far)
      if (!way) return []
      const height = way.levels ? gradeOf(way)(front) : hills(nearestOn(way.line, front).at)
      const at = onPlan(site, [0, half[1] - site.half[1]]).map(mm) as P2
      return [{ id, site: is, way: way.id, at, rotation, half, height }]
    })
}
