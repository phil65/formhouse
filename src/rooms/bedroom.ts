/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  beds: {
    type: 'string',
    enum: ['any', 'double', 'single', 'two'],
    default: 'any',
    description: 'Any: a double one where there is room for it',
  },
  corner: {
    type: 'string',
    enum: ['any', 'desk', 'reading', 'none'],
    default: 'any',
    description: 'What else is in a large one',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much else there is: a dresser, plants, lamps',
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

const text: string = `import type { Dice, OptionsOf, Place, Things, Where, Zone, ZoneWall } from 'formhouse/room'

export const meta = {
  about: 'A bedroom: a bed for one or two, a wardrobe, and a desk or a chair to read in where there is room',
  roles: ['bedroom'],
  tags: [],
} as const

export const options = {
  beds: { type: 'string', enum: ['any', 'double', 'single', 'two'], default: 'any', description: 'Any: a double one where there is room for it' },
  corner: { type: 'string', enum: ['any', 'desk', 'reading', 'none'], default: 'any', description: 'What else is in a large one' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is: a dresser, plants, lamps' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'How straight everything stands' },
  colors: { type: 'string', enum: ['any', 'earth', 'sea', 'berry', 'forest', 'plain'], default: 'any' },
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

/** The nearest step of an option, between its limits. */
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function bedroom(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [main, ...others] = where.zones as [Zone, ...Zone[]]
  const turn = (name: string, most = 20) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const all = [main, ...others]
  const walls = (more: Place = {}): Place[] => all.flatMap((zone) => zone.walls.map(({ place }) => ({ ...place, ...more })))
  const low = (zones: Zone[]): Place[] =>
    zones
      .flatMap((zone) => zone.walls)
      .toSorted((a, b) => b.low - a.low)
      .map(({ place }) => ({ ...place, clear: 0.8 }))
  const huge = where.area > 26
  const lamp = { height: 0.4 }

  const stand = (side: 'left' | 'right'): Things => [
    thing(\`nightstand-\${side}\`, {
      from: 'nightstand', extra: side === 'right',
      // Where there is room for one only, on either side.
      place: (side === 'left' ? (['left', 'right'] as const) : [side]).map((at) => ({ next_to: 'bed', side: at, distance: 0.05 })),
    }),
    thing(\`lamp-\${side}\`, { from: 'tablelamp', extra: true, options: lamp, place: { on: \`nightstand-\${side}\`, aside: 0.05 } }),
  ]
  /** With its head in the middle of a wall. */
  const double = ({ place, length, low, free }: ZoneWall, width: number): Things =>
    low >= width + 0.7 && [
      // Under a window with a low one, and on a short wall with room for one nightstand.
      thing('bed', { from: 'bed', options: { width, ...(free < width + 0.2 && { head: 0.75 }) }, place: [0.8, 0.6].map((clear) => ({ ...place, clear, ...(length < width + 1.25 && { along: dice.whole('end', 0, 1) }) })) }),
      stand('left'),
      stand('right'),
      thing('rug', { from: 'rug', extra: true, options: { width: step(width + 1.3, 0.1, 2, 3), depth: 1.5 }, place: { beneath: 'bed' } }),
    ]
  /** In a corner. */
  const single = ({ place }: ZoneWall, along: number): Things => [
    thing('bed', { from: 'bed', options: { width: 0.9 }, place: [{ ...place, along, clear: 0.5 }, { ...place, along }] }),
    thing('nightstand', { from: 'nightstand', place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.05 })) }),
    thing('lamp', { from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand' } }),
    thing('rug', {
      from: 'rug', extra: true, options: { shape: 'round', width: 1.2 },
      place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.2 })),
    }),
  ]
  /** Side by side with a nightstand between them. */
  const two = ({ place, low }: ZoneWall): Things =>
    low >= 2.6 && [
      thing('bed', { from: 'bed', options: { width: 0.9 }, place: { ...place, along: 0.12, clear: 0.6 } }),
      thing('nightstand', { from: 'nightstand', place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.08 })) }),
      thing('lamp', { from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand' } }),
      thing('bed-2', {
        from: 'bed', options: { width: 0.9 },
        place: (['left', 'right'] as const).map((side) => ({ next_to: 'nightstand', side, distance: 0.08 })),
      }),
    ]

  const long = Math.max(...main.walls.map(({ free }) => free))
  /** Of the wardrobe; in a small room a narrow one is better than none. */
  const wardrobe = [step(long * 0.45, 0.1, 1, 2.2), 1, 0.8].map((width) =>
    thing('wardrobe', { from: 'wardrobe', options: { width, mirror: dice.chance('mirror', 0.4) }, place: [0.7, 0.5].flatMap((clear) => walls({ clear })) }),
  )
  const liked = main.walls
    .map((wall) => ({ wall, good: Math.min(wall.low, 4) - (wall.doors.length ? 1.5 : 0) - wall.windows.length * 0.4 + dice.between(wall.side, 0, 1.6) }))
    .toSorted((a, b) => b.good - a.good)
    .map(({ wall }) => wall)
  const along = dice.whole('end', 0, 1)
  const ways = {
    double: [1.6, 1.4].flatMap((width) => liked.map((wall) => double(wall, width))),
    single: [along, 1 - along].flatMap((end) => liked.map((wall) => single(wall, end))),
    two: liked.map(two),
  }
  const beds = set.beds !== 'any' ? ways[set.beds] : where.area > 9 ? [...ways.double, ...ways.single.slice(0, 2)] : ways.single
  const possible = beds.filter(Boolean)
  const large = where.area > 15
  /** Where a second group goes. */
  const rest = others.length ? others : [main]
  const corner = set.corner === 'any' ? dice.pick('corner', ['desk', 'reading'] as const) : set.corner
  const isAny = set.colors === 'any'
  return {
    arrangements: wardrobe.flatMap((one) => (possible.length ? possible : ways.single).map((bed) => [bed, one])).slice(0, 24),
    things: [
      has('dresser', 0.8) && [
        thing('dresser', {
          from: 'dresser', extra: true, options: { width: dice.pick('chest', [0.8, 1, 1.2]) },
          place: [{ opposite: 'bed', clear: 0.6 }, ...walls({ clear: 0.6 })],
        }),
        thing('vase', { from: 'vase', extra: true, options: { twigs: dice.whole('twigs', 0, 6) }, place: { on: 'dresser', aside: -0.2 } }),
      ],
      large && set.beds !== 'two' && has('bench', 0.6) &&
        thing('bench', {
          from: 'bench', extra: true, options: { width: 1.2, back: false, pads: true, frame: 'wood' },
          place: { next_to: 'bed', side: 'front', distance: 0.05 },
        }),
      large && (corner === 'desk' || (huge && set.corner === 'any')) && [
        thing('desk', { from: 'desk', extra: set.corner === 'any', options: { width: 1.2 }, place: low(rest) }),
        thing('desk-chair', {
          from: 'chair', extra: true, place: { next_to: 'desk', side: 'front', distance: 0.02, facing: 'desk', turn: turn('desk') },
        }),
      ],
      large && (corner === 'reading' || (huge && set.corner === 'any')) && [
        thing('reading-chair', {
          from: 'armchair', extra: set.corner === 'any',
          place: rest.flatMap(({ corners }) => corners).map((place) => ({ ...place, distance: 0.3, clear: 0.6, turn: turn('reading') })),
        }),
        thing('reading-lamp', {
          from: 'floorlamp', extra: true, place: (['left', 'right'] as const).map((side) => ({ next_to: 'reading-chair', side, distance: 0.05 })),
        }),
        thing('reading-rug', { from: 'rug', extra: true, options: { shape: 'round', width: 1.6 }, place: { beneath: 'reading-chair' } }),
        others.length > 0 && thing('shelf', { from: 'shelf', extra: true, options: { width: 1.2 }, place: others.flatMap((zone) => zone.walls.map(({ place }) => ({ ...place, clear: 0.6 }))) }),
      ],
      has('plant', 0.8) &&
        thing('plant', {
          from: 'plant', extra: true, options: { height: step(dice.between('plant', 0.6, 1.5), 0.1, 0.6, 1.5) },
          place: all.flatMap(({ corners }) => corners),
        }),
    ],
    look: {
      values: {
        ...COLORS[isAny ? dice.pick('colors', KINDS) : set.colors],
        soft: dice.pick('soft', ['#e6dac4', '#dfe3e2', '#e8d5cb', '#c9d2c4', '#b9c6d2']),
        era: dice.pick('era', ['modern', 'modern', 'classic', 'rustic']),
        cover: dice.pick('cover', ['fabric', 'fabric', 'knit', 'checked', 'patchwork']),
      },
    },
    ...(set.paint !== 'none' && { walls: \`plaster:\${set.paint}\` }),
  }
}
`

export default text
