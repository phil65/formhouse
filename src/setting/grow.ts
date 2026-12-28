/** From the file to the place, as plain data. */
import { bounds } from '../house/plan.js'
import type { House, P2, Rect } from '../house/schema.js'
import { farFrom, onPlan } from './box.js'
import { read } from './check.js'
import { mm, reach } from './dice.js'
import { levelled } from './ground.js'
import type { Layout } from './layout.js'
import { factsOf } from './plots.js'
import type { Grown, GrownHouse, Plot, Setting } from './schema.js'
import { USUAL } from './schema.js'
import { treesOf } from './trees.js'

/** The rectangle around the outer walls of a house. */
export function wallsOf({ floors }: House): Rect {
  const outer = floors.flatMap(({ walls }) => walls.filter((wall) => wall.exterior))
  const faces = outer.flatMap(({ from, to, thickness }): P2[] => {
    const long = reach(to[0] - from[0], to[1] - from[1]) || 1
    // Half as thick, along the wall and across it.
    const [x, y] = [to[0] - from[0], to[1] - from[1]].map((n) => (n / long) * (thickness / 2)) as P2
    return [-1, 1].flatMap((side): P2[] => [
      [from[0] - x - y * side, from[1] - y + x * side],
      [to[0] + x - y * side, to[1] + y + x * side],
    ])
  })
  return bounds(faces).map(mm) as Rect
}

function houseOn(plot: Plot, layout: Layout, wish: { seed: number } | undefined): GrownHouse {
  const { id, rotation, height, half } = plot
  const seed = wish ? `own ${wish.seed}` : `${layout.seed}`
  const house = layout.style.house(factsOf(plot, layout.plots), `${seed}|${id}`)
  const walls = wallsOf(house)
  const own: P2 = [mm((walls[2] - walls[0]) / 2), mm((walls[3] - walls[1]) / 2)]
  // Its front is that of the plot, whatever room is left behind it.
  const at = onPlan(plot, [0, own[1] - half[1]]).map(mm) as P2
  return { id, at, rotation, half: own, height, house, walls }
}

/** What grows from a setting: always the same from the same one. Throws when it has errors (`checkSetting`). */
export function growSetting(given: Setting): Grown {
  const { problems, setting, layout } = read(given)
  if (!setting || !layout) throw new Error(problems.map(({ message }) => message).join('\n'))
  const { seed, size, hills, square, ways, plots, used, next } = layout
  const wishes = setting.plots ?? {}
  const houses = used.map((plot) => houseOn(plot, layout, wishes[plot.id] as { seed: number } | undefined))
  return {
    seed,
    style: setting.style,
    ground: levelled(size, hills, ways, plots),
    square,
    ways,
    plots,
    ...(next && { next: next.id }),
    houses,
    trees: treesOf(seed, size, setting.trees ?? USUAL.trees, ways, plots, used),
  }
}

/** The house on a plot, in coordinates of its own: a copy one may change. */
export function houseOf({ houses }: Grown, id: string): House | undefined {
  const found = houses.find((house) => house.id === id)
  return found && structuredClone(found.house)
}

/** The plot at a point of the plan, with or without a house: for a click. */
export const plotAt = ({ plots }: Grown, point: P2): Plot | undefined =>
  plots.find((plot) => farFrom(plot, point) < 0.6)
