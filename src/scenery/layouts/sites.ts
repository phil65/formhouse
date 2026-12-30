/** A green at the head of a lane, on high ground or overlooking the water. */
import type { P2 } from '../../house/schema.js'
import { corners, meet, onPlan } from '../box.js'
import { angleOf, mm, point, reach } from '../dice.js'
import { isOpen, styleOnSite } from '../districts.js'
import { gradeOf } from '../grades.js'
import { nearestOn } from '../ground.js'
import type { Lie } from '../layout.js'
import { GAP, isOnLand, plotFrom } from '../plots.js'
import type { Box, Plot, Scenery } from '../schema.js'
import { DEEP, WIDE } from '../style.js'
import { SHIPPED } from '../styles/index.js'
import { banksOf } from '../water/canals.js'
import { along, lengthOf } from '../ways.js'
import { clearOf } from './plots.js'
import type { Streets } from './types.js'

const GREENS = ['axis', 'hilltop', 'quay', 'green', 'court'] as const
type Spot = (typeof GREENS)[number]
export const isGreen = (is: string) => GREENS.some((kind) => kind === is)

/** No way has the same one. */
export function idIn(ways: Lie['ways'], is: Spot): string {
  let id: string = is
  for (let n = 2; ways.some((way) => way.id === id); n++) id = `${is}-${n}`
  return id
}

/** Face a way near the desired point. Even the smaller lawn has room for a mill's sails and a station platform. */
export function reserve(
  streets: Streets,
  size: number,
  is: Spot,
  aim: P2,
  inside: (p: P2) => boolean = () => true,
  fits: (site: Box) => boolean = () => true,
): Streets {
  const { ways, canals } = streets
  const clear = clearOf(
    streets,
    canals?.map((canal) => banksOf({ ...canal, wide: canal.wide + 3 })),
  )
  const sites = (streets.sites ??= [])
  const id = idIn(ways, is)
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
      if (!clear(site) || !fits(site)) continue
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

/** Metres up or down one may have to a corner of a site: more than for a house, for a castle likes a slope. */
const STEEP = 2.5
/** As good as so many metres nearer to the square: a spot a metre higher. */
const HIGHER = 8
/** Half the depth of the larger site. */
const LARGE = 10
/** There most houses have ended, as a share of the ground. */
const OUTSIDE = 0.38

/** The spot this building would like to be at: a lighthouse at the water, a castle high up, a mill beyond most houses, all others at the square. */
function aimOf(is: (...names: string[]) => boolean, size: number, { ways, hills, water }: Lie): P2 {
  const spots = ways.flatMap(({ line }) => line)
  const nearest = <T>(all: readonly T[], far: (one: T) => number) =>
    all.reduce((best, one) => (far(one) < far(best) ? one : best))
  const shore = ['sea', 'lake', 'river'].flatMap((kind) => water?.waters.find((one) => one.kind === kind) ?? [])[0]
  if (is('lighthouse') && shore) {
    const edge = [...shore.outline, shore.outline[0]!]
    return nearest(
      spots.map((spot) => nearestOn(edge, spot)),
      ({ far }) => far,
    ).at
  }
  if (!is('lighthouse', 'castle', 'windmill')) return [0, 0]
  const within = spots.filter((p) => Math.max(...p.map(Math.abs)) < size / 2 - 12)
  // Houses would take the wind.
  const outside = is('windmill') ? within.filter((p) => reach(...p) > size * OUTSIDE) : []
  return nearest(outside.length ? outside : within, (p) => reach(...p) - HIGHER * hills(p))
}

/**
 * A village keeps no site: `landmark` makes one, beside a way and as near as can be to where the building would like to
 * be. The plots it lies on go (`plots`: those that stay), but none at the square, and never so many that fewer than
 * `houses` are left.
 */
export function villageSite(
  { landmark, changes = {} }: Pick<Scenery, 'landmark' | 'changes'>,
  { size, paving, plots, houses, ...lie }: Lie & { size: number; paving: P2[]; plots: Plot[]; houses: number },
): { sites: NonNullable<Streets['sites']>; plots: Plot[] } | undefined {
  if (landmark === undefined) return undefined
  const { ways } = lie
  const id = idIn(ways, 'green')
  const own = Object.hasOwn(changes, id) ? changes[id] : undefined
  if (own === 'none') return undefined
  const besides = (box: Box) => plots.filter((plot) => !meet(plot, box, GAP))
  const fits = (box: Box) => {
    const [mark] = landmarksOn({ open: [], ways: [], sites: [{ ...box, id: '', is: 'green' }] }, { landmark }, lie)
    if (!mark || !isOnLand(mark, size, lie, STEEP)) return false
    const left = besides(box)
    return (
      left.filter((plot) => isOpen({ changes }, plot)).length >= houses &&
      plots.every((plot) => plot.way || left.includes(plot))
    )
  }
  const style = styleOnSite(landmark, own)
  const roles: readonly string[] = Object.hasOwn(SHIPPED, style) ? SHIPPED[style]!.meta.roles : []
  const is = (...names: string[]) => names.some((name) => roles.includes(name))
  const aim = aimOf(is, size, lie)
  const open: Streets['open'] = [{ id: 'square', outline: paving, is: 'square' }]
  const siteFor = (fits: (box: Box) => boolean) =>
    reserve({ open, ways: ways as Streets['ways'] }, size, 'green', aim, undefined, fits).sites!
  // On the small site a castle is only a keep.
  const large = is('castle') ? siteFor((box) => box.half[1] >= LARGE && fits(box)) : []
  const sites = large.length ? large : siteFor(fits)
  const [site] = sites
  return site && { sites, plots: besides(site) }
}
