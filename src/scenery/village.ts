/** A village: houses around a square, and along ways that wind out from it. */
import { pointInPolygon } from '../house/plan.js'
import { corners, roundCore } from './box.js'
import { cm, pick, reach } from './dice.js'
import { saidOf } from './districts.js'
import type { Ask, Beside, Plan } from './layout.js'
import { plotsOf } from './plots.js'
import { type Plot, USUAL } from './schema.js'
import { paving, squareFor } from './square.js'
import { waysOf } from './ways.js'

/** From the edge of a way to a sign with its name. */
const SIGN = 0.7
/** From the fronts at the square to the houses there. */
const SET = 2

/** Around all houses at the square. */
const ringOf = (plots: readonly Plot[]) =>
  Math.max(...plots.filter(({ way }) => !way).flatMap((plot) => corners(plot).map((p) => reach(...p))))

export function villageOf({ scenery, seed, size, room, roomOf }: Ask): Plan {
  const names = scenery.village?.ways ?? USUAL.ways
  const square = squareFor(seed, room, names.length)
  const around = paving(seed, square)
  const ways = waysOf(seed, size, names, square)
  const middle = square.radius + SET + room.deep / 2
  const roomAt = (way: string) => {
    const said = saidOf(scenery, way)
    const from = typeof said === 'object' ? said.from : undefined
    return (from !== undefined && roomOf(from)) || room
  }
  return {
    square,
    paving: around,
    ways,
    plotsOn: (lie) => plotsOf({ seed, size, room, roomAt, square, ...lie }),
    core: (plots) => roundCore(ringOf(plots)),
    central: (p) => cm(1 - Math.min(1, Math.max(0, reach(...p) - middle) / Math.max(1, size / 2 - middle))),
    isPaved: (p) => pointInPolygon(p, around),
    signs: ({ wide }) =>
      [2.5, 4.5].flatMap((metres) => ([1, -1] as const).map((side): Beside => [metres, side, wide / 2 + SIGN])),
    lined: [pick(ways, seed, 'outside', 'avenue', 'way').id],
    groves: [],
    usual: {},
  }
}
