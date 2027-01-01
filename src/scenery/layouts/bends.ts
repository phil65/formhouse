/** At a bend only the house needs a rectangle. The hedge can run to the middle of the spare ground. */
import type { P2 } from '../../house/schema.js'
import { meet, onPlan, seenFrom } from '../box.js'
import { angleOf, mm, reach } from '../dice.js'
import { occupies } from '../regions.js'
import type { Layout } from '../layout.js'
import type { Box, Plot } from '../schema.js'
import { clearOf } from './plots.js'

export function* neighbours(plots: Plot[]) {
  const byId = new Map(plots.filter((p) => !p.free).map((p) => [p.id, p]))
  for (const plot of plots) {
    if (plot.free) continue
    const match = /-([lr])(\d+)$/.exec(plot.id)
    if (!match) continue
    const next = byId.get(plot.way + '-' + match[1] + (Number(match[2]) + 1))
    if (next) yield match[1] === 'l' ? ([plot, next] as const) : ([next, plot] as const)
  }
}

export function betweenGardens(left: Plot, right: Plot, t: number): Box {
  const [x, y] = onPlan(left, [left.half[0], t * left.half[1]])
  const [u, v] = onPlan(right, [-right.half[0], t * right.half[1]])
  return {
    at: [mm((x + u) / 2), mm((y + v) / 2)],
    rotation: angleOf([u - x, v - y]),
    half: [reach(x - u, y - v) / 2, 0.2],
  }
}

export function hedgeEnds({ streets, used, water, free: ground }: Layout) {
  const ends = new Map<Plot, { left?: P2; right?: P2 }>()
  if (streets?.frontage !== 'garden') return ends
  const clear = clearOf(streets)
  for (const [left, right] of neighbours(used)) {
    const back = betweenGardens(left, right, 1)
    if (back.half[0] < 2 || back.half[0] > 13 || betweenGardens(left, right, -1).half[0] > 2) continue
    // A shorter garden must not give up a corner to the longer one.
    if (seenFrom(left, back.at)[0] < left.half[0] || seenFrom(right, back.at)[0] > -right.half[0]) continue
    const free = (box: Box) =>
      clear(box) &&
      !water?.isNear(box, 1) &&
      !ground?.regions.some((r) => occupies(r, box)) &&
      !used.some((plot) => !plot.free && plot !== left && plot !== right && meet(plot, box))
    if (!free(back) || !free(betweenGardens(left, right, 0))) continue
    ends.set(left, { ...ends.get(left), right: back.at })
    ends.set(right, { ...ends.get(right), left: back.at })
  }
  return ends
}
