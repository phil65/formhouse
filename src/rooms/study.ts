/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  desks: {
    type: 'integer',
    minimum: 1,
    maximum: 3,
    default: 1,
    description: 'One for each who works there',
  },
  middle: {
    type: 'boolean',
    default: false,
    description: 'The desk stands free and looks into the room, where there is room for that',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much else there is',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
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

const text: string = `import type { Dice, OptionsOf, Place, Things, Where, Zone } from 'formhouse/room'

export const meta = {
  about: 'A study: a desk with light from a window, shelves, and a chair to read in, but no bed',
  roles: ['study'],
  tags: [],
} as const

export const options = {
  desks: { type: 'integer', minimum: 1, maximum: 3, default: 1, description: 'One for each who works there' },
  middle: { type: 'boolean', default: false, description: 'The desk stands free and looks into the room, where there is room for that' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How straight everything stands' },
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

export default function study(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const all = where.zones
  const [main] = all as [Zone]
  const turn = (name: string, most = 20) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const walls = (more: Place = {}): Place[] => all.flatMap((zone) => zone.walls.map(({ place }) => ({ ...place, ...more })))

  // Light from the side or from the front is best.
  const light = all
    .flatMap((zone) => zone.walls)
    .map((wall) => ({ ...wall, good: Math.min(wall.low, 2) + (wall.windows.length ? 1 : 0) + dice.between(\`\${wall.side} \${wall.length}\`, 0, 1.5) }))
    .toSorted((a, b) => b.good - a.good)
  const names = Array.from({ length: set.desks }, (_, i) => (i ? \`desk-\${i + 1}\` : 'desk'))
  const chair = (desk: string): Things =>
    thing(desk.replace('desk', 'chair'), {
      from: 'chair', place: { next_to: desk, side: 'front', distance: 0.02, facing: desk, turn: turn(desk) },
    })
  /** One in front of each other wall, or beside each other. */
  const byWall = (first: number, width: number): Things =>
    names.map((name, i) => [
      thing(name, {
        from: 'desk', options: { width },
        place: light.map((_, at) => ({ ...light[(at + first + i) % light.length]!.place, clear: 0.8 })),
      }),
      chair(name),
    ])
  const [wide, deep] = main.size
  /** Whoever sits there has a wall behind and looks into the room. */
  const free = (turned: number): Things =>
    Math.min(wide, deep) > 2.8 && names.length === 1 && [
      thing('desk', { from: 'desk', options: { width: 1.6, depth: 0.8 }, place: { center: true, within: main.rect, clear: 0.7, turn: turned } }),
      chair('desk'),
      thing('rug', { from: 'rug', extra: true, options: { width: 2.6, depth: 2 }, place: { beneath: 'desk' } }),
    ]
  const middle = [0, 90, 180, 270].toSorted((a, b) => dice.between(\`\${b}\`, 0, 1) - dice.between(\`\${a}\`, 0, 1)).map(free)
  const width = step(Math.min(...light.slice(0, set.desks).map(({ low }) => low)) * 0.7, 0.1, 1, 1.8)
  const besides = [width, 1].flatMap((one) => light.map((_, i) => byWall(i, one)))
  return {
    arrangements: [...(set.middle ? middle : []), ...besides].filter(Boolean).slice(0, 24),
    things: [
      thing('shelf', { from: 'shelf', options: { width: dice.pick('shelf', [1, 1.3, 1.6]), height: 2.1, boards: 6 }, place: walls({ clear: 0.5 }) }),
      thing('shelf-2', { from: 'shelf', extra: true, options: { width: 1, height: 2.1, boards: 6 }, place: [{ next_to: 'shelf', side: 'right', distance: 0.02 }, { next_to: 'shelf', side: 'left', distance: 0.02 }] }),
      has('armchair', 1) && [
        thing('armchair', {
          from: 'armchair', extra: true,
          place: all.toReversed().flatMap(({ corners }) => corners).map((place) => ({ ...place, distance: 0.25, clear: 0.5, turn: turn('armchair') })),
        }),
        thing('floorlamp', {
          from: 'floorlamp', extra: true,
          place: [...(['left', 'right'] as const).map((side) => ({ next_to: 'armchair', side, distance: 0.05 })), ...main.corners],
        }),
        thing('armchair-rug', { from: 'rug', extra: true, options: { shape: 'round', width: 1.6 }, place: { beneath: 'armchair' } }),
      ],
      has('dresser', 0.5) && thing('dresser', { from: 'dresser', extra: true, options: { width: 0.8 }, place: walls({ clear: 0.5 }) }),
      has('plant', 0.8) &&
        thing('plant', {
          from: 'plant', extra: true, options: { height: step(dice.between('plant', 0.6, 1.5), 0.1, 0.6, 1.5) },
          place: all.flatMap(({ corners }) => corners),
        }),
    ],
    look: {
      values: {
        ...COLORS[set.colors === 'any' ? dice.pick('colors', KINDS) : set.colors],
        era: dice.pick('era', ['modern', 'classic', 'rustic']),
        cloth: dice.pick('cloth', ['fabric', 'leather', 'checked']),
      },
    },
    ...(set.paint !== 'none' && { walls: \`plaster:\${set.paint}\` }),
  }
}
`

export default text
