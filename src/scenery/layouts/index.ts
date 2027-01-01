import { area, bounds, pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { corners, rectCore } from '../box.js'
import { angleOf, cm, facing, mm, point, reach, smooth } from '../dice.js'
import { saidOf } from '../districts.js'
import { nearestOn } from '../ground.js'
import type { Ask, Beside, Plan } from '../layout.js'
import type { Grown } from '../schema.js'
import { along, lengthOf, wayId } from '../ways.js'
import { banksOf } from '../water/canals.js'
import { shoreToShore, entersGround, joinedWays } from './network.js'
import { LAYOUTS } from './fields.js'
import { inWalkingOrder, plotsBeside, settled } from './plots.js'
import type { Drawn, LayoutSaid, Streets } from './types.js'

export { LAYOUTS }

export function freezeLayout(grown: Grown): Drawn {
  if (!grown.layout) throw new Error('Only a place with layout can keep its streets')
  // What stands on a site follows from the scenery, as every other house does.
  return structuredClone({
    ...grown.layout,
    plots: grown.plots.filter((plot) => !plot.site),
  })
}

function drawn({ square, open, ways, canals, sites, plots, things, trees, rails, frontage }: Drawn): Streets {
  return {
    open: open ?? [{ id: 'square', outline: square, is: 'square' }],
    ways: ways.map(({ name, line, id = wayId(name), wide = 4, is = 'lane', ...rest }) => ({
      name,
      line: line.map((p) => p.map(mm) as P2),
      id,
      wide,
      is,
      ...rest,
    })),
    ...(frontage && { frontage }),
    ...(canals && { canals }),
    ...(sites && { sites }),
    ...(plots && { plots }),
    ...(things && { things }),
    ...(trees && { trees: trees.map((tree) => ({ ...tree, at: tree.at.map(mm) as P2 })) }),
    ...(rails && { rails: rails.map((rail) => ({ ...rail, line: rail.line.map((p) => p.map(mm) as P2) })) }),
  }
}

export function streetsOf(ask: Ask, said: LayoutSaid) {
  const options = typeof said === 'string' ? { kind: said } : said
  const streets = 'kind' in options ? LAYOUTS[options.kind].make(ask, options.names ?? []) : drawn(options)
  const houses = options.houses ?? ('kind' in options ? LAYOUTS[options.kind].houses : undefined)
  const square = streets.open[0]!.outline
  const ways = joinedWays([
    ...streets.ways,
    {
      id: 'square',
      name: '',
      is: 'lane' as const,
      wide: 0,
      line: [...square, square[0]!],
    },
  ]).slice(0, -1)
  const out = (p: P2) => Math.max(...p.map(Math.abs)) >= ask.size / 2
  for (const way of ways) {
    if (out(way.line[0]!) && entersGround(way.line, ask.size / 2)) way.through = true
    const end = way.line.at(-1)!
    if (!out(end) && !way.until) {
      const other = ways.find((one) => one !== way && nearestOn(one.line, end).far < 0.001)
      way.until =
        other?.id ??
        streets.open.find(
          ({ outline }) =>
            pointInPolygon(end, outline) || nearestOn([...outline, outline[0]!], end).far <= way.wide / 2,
        )?.id ??
        way.id
    }
  }
  return { streets: { ...streets, ways }, houses }
}

export function networkOf(ask: Ask): Plan {
  const { scenery, size, room, seed, roomOf } = ask
  const { streets, houses } = streetsOf(ask, scenery.layout!)
  const { open, ways } = streets
  const garden = streets.frontage === 'garden'
  const paving = open[0]!.outline
  const [west, south, east, north] = bounds(paving)
  const center: P2 | undefined = pointInPolygon([0, 0], paving) ? undefined : [(west + east) / 2, (south + north) / 2]
  const [cx, cy] = center ?? [0, 0]
  const radius = Math.max(...paving.map((p) => reach(p[0] - cx, p[1] - cy)))
  const rim = [...paving, paving[0]!]
  const off = (p: P2) => (pointInPolygon(p, paving) ? 0 : nearestOn(rim, p).far)
  const spots = (margin: number, each: number) =>
    paving.flatMap((a, i) => {
      const b = rim[i + 1]!
      const length = lengthOf([a, b])
      const count = Math.floor(length / each)
      const angle = angleOf([b[0] - a[0], b[1] - a[1]]) + 90 * Math.sign(area(paving))
      return Array.from({ length: count }, (_, j) => ({
        at: point(angle, margin, along([a, b], (length * (j + 0.5)) / count)!),
        rotation: facing(angle),
      })).filter(({ at }) => pointInPolygon(at, paving))
    })
  const roomAt = (id: string) => {
    const change = saidOf(scenery, id)
    return (typeof change === 'object' && change.from && roomOf(change.from)) || room
  }
  const r = Math.min(39, size / 2 - 30)
  return {
    streets,
    houses,
    square: {
      radius,
      ...(center && { center }),
      level: Math.min(size / 3, radius + 8),
      off,
      lamps: spots(3.65, 13),
      stalls: spots(4.5, 4),
    },
    paving,
    ways,
    core: () =>
      rectCore(
        bounds([
          [-r, -r],
          [r, r],
          ...(streets.canals ?? []).flatMap(banksOf),
          ...ways.flatMap((w) => (w.levels && !w.through && w.until ? w.line : [])),
          ...open.flatMap((place) => place.outline),
          ...(streets.sites ?? []).flatMap(corners),
        ]),
      ),
    plotsOn: ({ ways, ...lie }) => {
      const here = { ...streets, ways: ways as Streets['ways'] }
      if (!streets.plots) return plotsBeside(here, room, { ...lie, seed, size, roomAt })
      const isLaidOut = typeof scenery.layout === 'string' || 'kind' in scenery.layout!
      return inWalkingOrder(here, isLaidOut ? settled(here, streets.plots, size, { ...lie, ways }) : streets.plots)
    },
    central: (p) => cm(1 - smooth(off(p) / (size * 0.45))),
    isPaved: (p) => open.some(({ is, outline }) => is !== 'green' && pointInPolygon(p, outline)),
    signs: (way) => {
      const { line, wide, through } = way
      const length = lengthOf(line)
      const spots: Beside[] = []
      for (let m = 4; m < length; m += 4) for (const side of [1, -1] as const) spots.push([m, side, wide / 2 + 0.7])
      if (garden && !through && !shoreToShore(way, ways)) return spots
      return spots.sort(([a], [b]) => reach(...along(line, a)!) - reach(...along(line, b)!))
    },
    lined: ways.filter((way) => way.is === 'street' || (garden && way.is === 'lane')).map((way) => way.id),
    groves: [],
    slopes: (p) => 0.25 + 0.75 * smooth((reach(...p) - size * 0.25) / (size * 0.24)),
    usual: garden
      ? { gardens: 'hedge', cars: 18, fields: false, lamps: true, stalls: 0 }
      : {
          gardens: 'open',
          stalls: 4,
          lamps: true,
          ...(streets.canals && {
            gardens: 'none',
            avenue: 'round',
            fields: false,
            boats: true,
          }),
        },
  }
}
