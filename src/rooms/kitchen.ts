/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  fitted: {
    type: 'boolean',
    default: false,
    description: 'A fitted kitchen: a single run of units with opening fronts, on a clear wall of at least 2.2 m',
  },
  seats: {
    type: 'integer',
    minimum: 0,
    maximum: 8,
    default: 4,
    description: 'At a table, as far as there is room',
  },
  fronts: {
    type: 'string',
    enum: ['any', 'light', 'wood', 'color'],
    default: 'any',
    description: 'Finish of the doors',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much else there is: a dresser, a shelf, plants',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'How straight everything stands',
  },
  colors: {
    type: 'string',
    enum: ['any', 'earth', 'sea', 'berry', 'forest', 'plain'],
    default: 'any',
    description: 'Palette for the room',
  },
  wood: {
    type: 'string',
    anyOf: [
      {
        enum: ['any'],
      },
      {
        format: 'color',
      },
    ],
    default: 'any',
    description: 'Of the units, as the furniture of a look; any: as in the colors',
  },
  paint: {
    type: 'string',
    anyOf: [
      {
        enum: ['none'],
      },
      {
        format: 'color',
      },
    ],
    default: 'none',
    description: 'Of the walls',
  },
}

const text: string = `import type { Dice, OptionsOf, Things, Where, Zone, ZoneWall } from 'formhouse/room'

export const meta = {
  about: 'A kitchen: units with a sink, a stove and a fridge along a wall, and a table where there is room for one',
  roles: ['kitchen'],
  tags: [],
} as const

export const options = {
  fitted: { type: 'boolean', default: false, description: 'A fitted kitchen: a single run of units with opening fronts, on a clear wall of at least 2.2 m' },
  seats: { type: 'integer', minimum: 0, maximum: 8, default: 4, description: 'At a table, as far as there is room' },
  fronts: { type: 'string', enum: ['any', 'light', 'wood', 'color'], default: 'any', description: 'Finish of the doors' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is: a dresser, a shelf, plants' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'How straight everything stands' },
  colors: { type: 'string', enum: ['any', 'earth', 'sea', 'berry', 'forest', 'plain'], default: 'any', description: 'Palette for the room' },
  wood: { type: 'string', anyOf: [{ enum: ['any'] }, { format: 'color' }], default: 'any', description: 'Of the units, as the furniture of a look; any: as in the colors' },
  paint: { type: 'string', anyOf: [{ enum: ['none'] }, { format: 'color' }], default: 'none', description: 'Of the walls' },
} as const

const COLORS = {
  earth: { fabric: '#b5714a', soft: '#eadfca', accent: '#d9a441', wood: '#a5764a' },
  sea: { fabric: '#54788c', soft: '#e4e6e0', accent: '#d98a5b', wood: '#c39a6b' },
  berry: { fabric: '#8c4a5a', soft: '#ecdcd6', accent: '#c9a35c', wood: '#7a5236' },
  forest: { fabric: '#66785a', soft: '#e9e2cf', accent: '#c4693d', wood: '#94683f' },
  plain: { fabric: '#a8a59c', soft: '#efece4', accent: '#56636b', wood: '#d0b186' },
}
const KINDS = ['earth', 'sea', 'berry', 'forest', 'plain'] as const
const STOVE = 0.6
const FRIDGE = 0.65

/** The nearest step of an option, between its limits. */
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function kitchen(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [main, ...others] = where.zones as [Zone, ...Zone[]]
  const colors = COLORS[set.colors === 'any' ? dice.pick('colors', KINDS) : set.colors]
  const wood = set.wood === 'any' ? colors.wood : set.wood
  const fronts = set.fronts === 'any' ? dice.pick('fronts', ['light', 'light', 'wood', 'color'] as const) : set.fronts
  const finish = { light: colors.soft, wood, color: colors.fabric }[fronts]
  const turn = (name: string, most = 12) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))

  /** Up the wall, or under its windows. */
  const row = ({ place, free, low }: ZoneWall, high: boolean, along: number, more: number): Things => {
    const width = step((high ? free : low) - STOVE - more - 0.15, 0.1, 0.8, 3)
    const [near, far] = along ? (['right', 'left'] as const) : (['left', 'right'] as const)
    const sides = [near, far]
    return (high ? free : low) >= 0.8 + STOVE + more && [
      thing('units', {
        from: 'sinkunit', options: { width, upper: high, fronts: finish, ...(set.wood !== 'any' && { wood }) },
        // The rest stands beside them, away from the corner.
        place: [{ ...place, along, clear: 0.9 }, { ...place, clear: 0.9 }],
      }),
      thing('stove', { from: 'stove', place: sides.map((side) => ({ next_to: 'units', side, distance: 0.01 })) }),
      thing('fridge', {
        from: 'fridge',
        place: [
          ...sides.flatMap((side) => [
            { next_to: 'stove', side, distance: 0.02 },
            { next_to: 'units', side, distance: 0.02 },
          ]),
          ...where.zones.flatMap(({ corners }) => corners.map((corner) => ({ ...corner, clear: 0.6 }))),
        ],
      }),
    ]
  }
  const liked = where.zones
    .flatMap(({ walls }) => walls)
    .map((wall) => ({ wall, good: Math.min(wall.free, 3.6) + 0.3 * Math.min(wall.low, 3) + dice.between(wall.side, 0, 0.8) }))
    .toSorted((a, b) => b.good - a.good)
    .slice(0, 4)
    .map(({ wall }) => wall)
  const end = dice.whole('end', 0, 1)
  const fitted = set.fitted && where.high >= 2.16 ? liked.flatMap(({ free, place }) => {
    if (free < 2.2) return []
    return [thing('units', {
      from: 'kitchenrun',
      options: {
        width: step(free - 0.1, 0.1, 2.1, 4.8),
        ...(set.fronts !== 'any' && { accent: finish }),
        ...(set.wood !== 'any' && { wood }),
      },
      place: [{ ...place, along: end, clear: 0.9 }, { ...place, clear: 0.9 }],
    })]
  }) : []
  const rows = [FRIDGE, 0].flatMap((more) =>
    liked.flatMap((wall) => [true, false].flatMap((high) => [end, 1 - end].map((along) => row(wall, high, along, more)))),
  )

  const [wide, deep] = main.size
  const short = Math.min(wide, deep)
  const seats = Math.min(set.seats, where.area < 9 ? 0 : where.area < 13 ? 2 : 8)
  const long = step((Math.ceil((seats - 2) / 2) || 1) * 0.62 + 0.35, 0.1, 0.8, 2)
  const diameter = seats > 3 ? 1.1 : 0.9
  const round = seats > 0 && seats < 6 && dice.chance('round', 0.4)
  const zone = others.find(({ size }) => Math.min(...size) > 2.4) ?? main
  const table: Things = seats > 0 && short > 1.9 && [
    thing('table', {
      from: 'table', extra: where.area < 13,
      options: round ? { shape: 'round', width: diameter, depth: diameter } : { width: long, depth: 0.8 },
      place: [
        ...[0.95, 0.75].map((clear) => ({ within: zone.rect, clear, turn: zone.size[0] >= zone.size[1] ? 0 : 90 })),
        ...zone.walls.map(({ place }) => ({ ...place, clear: 0.6 })),
        ...zone.corners,
      ],
    }),
    Array.from({ length: seats }, (_, i) =>
      thing(\`chair-\${i + 1}\`, { from: 'chair', extra: where.area < 13 || i > 1, place: { around: 'table', turn: turn(\`seat \${i}\`) } }),
    ),
  ]
  const walls = where.zones.flatMap((one) => one.walls.map(({ place }) => ({ ...place, clear: 0.6 })))
  return {
    arrangements: [...fitted, ...rows].filter(Boolean).slice(0, 24),
    things: [
      table,
      where.area > 14 && has('dresser', 0.8) && [
        thing('dresser', { from: 'dresser', extra: true, options: { width: dice.pick('wide', [0.8, 1, 1.3]) }, place: walls }),
        thing('vase', { from: 'vase', extra: true, place: { on: 'dresser', aside: 0.2 } }),
      ],
      where.area > 18 && has('shelf', 0.6) && thing('shelf', { from: 'shelf', extra: true, options: { width: 0.8 }, place: walls }),
      has('plant', 0.7) &&
        thing('plant', {
          from: 'plant', extra: true, options: { height: step(dice.between('plant', 0.5, 1.2), 0.1, 0.5, 1.2) },
          place: where.zones.flatMap(({ corners }) => corners),
        }),
    ],
    look: { values: { ...colors, era: dice.pick('era', ['modern', 'classic', 'rustic']), back: dice.pick('back', ['slats', 'rails', 'panel']) } },
    ...(set.paint !== 'none' && { walls: \`plaster:\${set.paint}\` }),
  }
}
`

export default text
