/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  seats: {
    type: 'integer',
    minimum: 2,
    maximum: 10,
    default: 6,
    description: 'As far as there is room',
  },
  shape: {
    type: 'string',
    enum: ['any', 'oblong', 'round'],
    default: 'any',
    description: 'Of the table',
  },
  corner: {
    type: 'boolean',
    default: true,
    description: 'Armchairs in the other part of a large one',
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
  about: 'A dining room: a table with chairs around it, and a dresser for what goes on it',
  roles: ['dining'],
  tags: [],
} as const

export const options = {
  seats: { type: 'integer', minimum: 2, maximum: 10, default: 6, description: 'As far as there is room' },
  shape: { type: 'string', enum: ['any', 'oblong', 'round'], default: 'any', description: 'Of the table' },
  corner: { type: 'boolean', default: true, description: 'Armchairs in the other part of a large one' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is: a dresser, a shelf, plants' },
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

export default function dining(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [main, ...others] = where.zones as [Zone, ...Zone[]]
  const turn = (name: string, most = 20) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const walls = (zone: Zone, clear: number): Place[] => zone.walls.map(({ place }) => ({ ...place, clear }))

  const far = others[0] ?? (where.area > 22 ? main : undefined)
  const isShelf = dice.chance('shelf', 0.35)
  const isAny = set.colors === 'any'
  return {
    things: [
      suite('dining', {
        place: { within: main.rect },
        options: { seats: set.seats, shape: set.shape, tidy: set.tidy },
      }),
      has('dresser', 1) && [
        isShelf
          ? thing('shelf', { from: 'shelf', extra: true, options: { width: 1.2 }, place: walls(main, 0.5) })
          : thing('dresser', { from: 'dresser', extra: true, options: { width: dice.pick('wide', [1, 1.3, 1.6]) }, place: walls(main, 0.5) }),
        !isShelf && thing('vase', { from: 'vase', extra: true, options: { twigs: dice.whole('twigs', 0, 7) }, place: { on: 'dresser', aside: 0.2 } }),
      ],
      !!far && set.corner && [
        // Not the suite "reading": houses have changes to these things by their names.
        Math.min(...far.size) < 3
          ? thing('armchair', {
              from: 'armchair',
              extra: true,
              place: far.corners.map((place) => ({ ...place, distance: 0.25, clear: 0.6, turn: turn('armchair') })),
            })
          : [
              thing('low-table', {
                from: 'coffeetable',
                extra: true,
                options: { shape: 'round', width: 0.6, topHeight: 0.5 },
                place: { within: far.rect, clear: 0.9, turn: far.size[0] > far.size[1] ? 0 : 90 },
              }),
              (['left', 'right'] as const).map((side) =>
                thing(\`armchair-\${side}\`, {
                  from: 'armchair',
                  extra: true,
                  place: { next_to: 'low-table', side, distance: 0.2, facing: 'low-table', turn: turn(side) },
                }),
              ),
              thing('low-rug', { from: 'rug', extra: true, options: { shape: 'round', width: 2.2, depth: 2.2 }, place: { beneath: 'low-table' } }),
            ],
        far !== main && thing('low-shelf', { from: 'shelf', extra: true, options: { width: 1.2 }, place: walls(far, 0.5) }),
      ],
      thing('floorlamp', { from: 'floorlamp', extra: true, place: [...(far?.corners ?? []), ...main.corners] }),
      ['plant', 'plant-2'].map(
        (name, i) =>
          has(name, 0.9 - i * 0.3) &&
          thing(name, {
            from: 'plant',
            extra: true,
            options: { height: step(dice.between(name, 0.7, 1.7), 0.1, 0.7, 1.7) },
            place: [...others, main].flatMap(({ corners }) => corners),
          }),
      ),
    ],
    look: {
      values: {
        ...COLORS[isAny ? dice.pick('colors', KINDS) : set.colors],
        era: dice.pick('era', ['modern', 'modern', 'classic', 'rustic']),
        back: dice.pick('back', ['slats', 'rails', 'panel']),
      },
    },
    ...(set.paint !== 'none' && { walls: \`plaster:\${set.paint}\` }),
  }
}
`

export default text
