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

const text: string = `import type { Dice, OptionsOf, Place, Where, Zone } from 'formhouse/room'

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

const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function bedroom(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [main, ...others] = where.zones as [Zone, ...Zone[]]
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const all = [main, ...others]
  const walls = (more: Place = {}): Place[] => all.flatMap((zone) => zone.walls.map(({ place }) => ({ ...place, ...more })))
  const huge = where.area > 26
  const large = where.area > 15
  const rest = others.length ? others : [main]
  const corner = set.corner === 'any' ? dice.pick('corner', ['desk', 'reading'] as const) : set.corner
  const isAny = set.colors === 'any'

  const long = Math.max(...main.walls.map(({ free }) => free))
  /** Of the wardrobe; in a small room a narrow one is better than none. */
  const wardrobes = [step(long * 0.45, 0.1, 1, 2.2), 1, 0.8].map((width) =>
    thing('wardrobe', {
      from: 'wardrobe',
      options: { width, mirror: dice.chance('mirror', 0.4) },
      place: [0.7, 0.5].flatMap((clear) => walls({ clear })),
    }),
  )
  // Pair bed wall choices with wardrobe widths so \`arrange\` can move the bed to another wall when the wardrobe needs space.
  const liked = main.walls
    .map((wall) => ({
      wall,
      good: Math.min(wall.low, 4) - (wall.doors.length ? 1.5 : 0) - wall.windows.length * 0.4 + dice.between(wall.side, 0, 1.6),
    }))
    .toSorted((a, b) => b.good - a.good)
    .map(({ wall }) => wall)
  const bedOptions =
    set.beds === 'any' && where.area > 9
      ? [
          ...liked.filter((w) => w.low >= 2.3).map((w) => suite('sleeping', { place: w.place, options: { beds: 'double', width: 1.6 } })),
          ...liked.filter((w) => w.low >= 2.1).map((w) => suite('sleeping', { place: w.place, options: { beds: 'double', width: 1.4 } })),
          ...liked.slice(0, 2).map((w) => suite('sleeping', { place: w.place, options: { beds: 'single', width: 0.9 } })),
        ]
      : liked.map((w) => suite('sleeping', { place: w.place, options: { beds: set.beds, width: set.beds === 'single' ? 0.9 : 1.6 } }))
  const possible = bedOptions.length
    ? bedOptions
    : [suite('sleeping', { place: { within: main.rect }, options: { beds: set.beds, width: 1.6 } })]

  return {
    arrangements: wardrobes.flatMap((wardrobe) => possible.map((beds) => [beds, wardrobe])).slice(0, 24),
    things: [
      has('dresser', 0.8) && [
        thing('dresser', {
          from: 'dresser',
          extra: true,
          options: { width: dice.pick('chest', [0.8, 1, 1.2]) },
          place: [{ opposite: 'bed', clear: 0.6 }, ...walls({ clear: 0.6 })],
        }),
        thing('vase', { from: 'vase', extra: true, options: { twigs: dice.whole('twigs', 0, 6) }, place: { on: 'dresser', aside: -0.2 } }),
      ],
      large && set.beds !== 'two' && has('bench', 0.6) &&
        thing('bench', {
          from: 'bench',
          extra: true,
          options: { width: 1.2, back: false, pads: true, frame: 'wood' },
          place: { next_to: 'bed', side: 'front', distance: 0.05 },
        }),
      large && (corner === 'desk' || (huge && set.corner === 'any')) &&
        suite('desk', {
          place: rest.map((zone) => ({ within: zone.rect })),
          prefix: 'desk',
          options: { width: 1.2, tidy: set.tidy },
          extra: set.corner === 'any',
        }),
      large && (corner === 'reading' || (huge && set.corner === 'any')) && [
        suite('reading', {
          place: rest.map((zone) => ({ within: zone.rect })),
          prefix: 'reading',
          options: { seats: 1, tidy: set.tidy },
          extra: set.corner === 'any',
        }),
        others.length > 0 &&
          thing('shelf', {
            from: 'shelf',
            extra: true,
            options: { width: 1.2 },
            place: others.flatMap((zone) => zone.walls.map(({ place }) => ({ ...place, clear: 0.6 }))),
          }),
      ],
      has('plant', 0.8) &&
        thing('plant', {
          from: 'plant',
          extra: true,
          options: { height: step(dice.between('plant', 0.6, 1.5), 0.1, 0.6, 1.5) },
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
