/** Where a street plan leaves room for trees before the woods grow. */
import type { P2 } from '../../house/schema.js'
import { farFrom, onPlan } from '../box.js'
import { mm } from '../dice.js'
import { isGraded } from '../grades.js'
import { nearestOn } from '../ground.js'
import { nearGround } from '../regions.js'
import type { Layout } from '../layout.js'
import type { Plot } from '../schema.js'
import { along, lengthOf } from '../ways.js'
import { parallel } from '../water/canals.js'
import { neighbours, betweenGardens } from './bends.js'
import { isGreen } from './sites.js'

/** Fill the wide end of the gap between neighbours whose gardens fan apart. */
function* cornersOf(plots: Plot[]) {
  for (const [left, right] of neighbours(plots)) {
    for (const t of [0.8, 0.3, -0.2, -0.7]) {
      const strip = betweenGardens(left, right, t)
      const w = strip.half[0]
      if (w >= 6 && w < 15) {
        for (const side of [-1, 1]) yield onPlan(strip, [(side * w) / 2, 0]).map(mm) as P2
      } else if (w >= 2.5 && w < 6) yield strip.at
    }
  }
}

function* bothSides(line: P2[], offset: number, step: number) {
  for (const side of [-1, 1]) {
    const row = parallel(line, side * offset)
    const length = lengthOf(row)
    for (let m = 5; m < length; m += step) yield along(row, m)!.map(mm) as P2
  }
}

function* rows({ streets, plots, used, ways, hills }: Layout) {
  for (const site of streets?.sites ?? []) {
    if (!isGreen(site.is) || site.half[0] < 5 || site.half[1] < 5) continue
    const [w, d] = site.half
    for (const side of [-1, 1]) for (const y of [2 - d, d - 2]) yield onPlan(site, [side * (w - 2.5), y]).map(mm) as P2
  }
  if (streets?.frontage === 'garden') yield* cornersOf(used)
  if (isGraded(ways)) {
    // Break up the banks beside the lane where the strip is too narrow for a house.
    for (const way of ways) {
      if (way.is !== 'lane') continue
      for (const p of bothSides(way.line, way.wide / 2 + 3, 10))
        if (Math.abs(hills(p) - hills(nearestOn(way.line, p).at)) > 0.08) yield p
    }
    const built = new Set(used)
    for (const plot of plots) {
      if (plot.free || built.has(plot)) continue
      for (const side of [-1, 1]) yield onPlan(plot, [side * plot.half[0] * 0.55, 0]).map(mm) as P2
    }
  }
  // The promenade continues beyond the last house, including on banks without a street.
  for (const canal of streets?.canals ?? []) yield* bothSides(canal.line, canal.wide / 2 + 9, 8)
}

export function grovesIn(layout: Layout): P2[] {
  const { size, ways, water, used, isPaved } = layout
  const trees: P2[] = []
  for (const p of rows(layout)) {
    if (Math.max(...p.map(Math.abs)) >= size / 2 - 3 || isPaved(p) || (water && water.off(p) < 2)) continue
    if (ways.some(({ line, wide }) => nearestOn(line, p).far < wide / 2 + 2)) continue
    if (nearGround(layout.free?.regions, p, 2) || used.some((plot) => !plot.free && farFrom(plot, p) < 2)) continue
    trees.push(p)
    if (trees.length >= 240) break
  }
  return trees
}
