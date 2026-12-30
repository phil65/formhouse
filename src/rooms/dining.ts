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

const text: string = `import type { Dice, OptionsOf, Place, Things, Where, Zone } from 'formhouse/room'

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

/** The nearest step of an option, between its limits. */
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function dining(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [main, ...others] = where.zones as [Zone, ...Zone[]]
  const turn = (name: string, most = 12) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const walls = (zone: Zone, clear: number): Place[] => zone.walls.map(({ place }) => ({ ...place, clear }))

  const chairs = (count: number, needed: number): Things =>
    Array.from({ length: count }, (_, i) =>
      thing(\`chair-\${i + 1}\`, { from: 'chair', extra: i >= needed, place: { around: 'table', turn: turn(\`seat \${i}\`) } }),
    )
  const [wide, deep] = main.size
  const [long, short] = [Math.max(wide, deep), Math.min(wide, deep)]
  /** A table of another look may be larger than this one asks for. */
  const inside = (free: number, turned = 0): Place[] =>
    [free, free - 0.2].map((clear) => ({ center: true, within: main.rect, clear, turn: turned }))
  /** In the middle, along the room; \`free\`: metres around it. */
  const middle = (free: number): Things => {
    const seats = Math.min(set.seats, 2 * Math.floor((long - 2 * free - 0.3) / 0.62) + 2)
    const width = step((Math.ceil((seats - 2) / 2) || 1) * 0.62 + 0.45, 0.1, 0.8, 2.8)
    return short - 2 * free > 0.6 && seats > 1 && [
      thing('table', {
        from: 'table', options: { width, runner: dice.chance('runner', 0.4) },
        place: inside(free, wide >= deep ? 0 : 90),
      }),
      chairs(seats, Math.min(seats, 4)),
      thing('rug', { from: 'rug', extra: true, options: { width: step(width + 1.4, 0.1, 1.8, 4), depth: 2.3 }, place: { beneath: 'table' } }),
    ]
  }
  const round = (free: number): Things => {
    const width = step(Math.min(short - 2 * free, 0.5 + set.seats * 0.15), 0.1, 0.8, 1.6)
    return short - 2 * free >= 0.8 && [
      thing('table', { from: 'table', options: { shape: 'round', width }, place: inside(free) }),
      // Two on a side of a large one.
      chairs(Math.min(set.seats, 2 * Math.floor((width - 0.3) / 0.62) + 2), 3),
      thing('rug', { from: 'rug', extra: true, options: { shape: 'round', width: step(width + 1.4, 0.1, 2, 3) }, place: { beneath: 'table' } }),
    ]
  }
  /** Where the room is too narrow to walk around it. */
  const aside = main.walls
    .toSorted((a, b) => b.low - a.low)
    .map(({ place, side, low }): Things => {
      const width = step(low * 0.5, 0.1, 0.8, 1.6)
      const isAcross = side === 'north' || side === 'south'
      const rows = Math.max(1, Math.floor((width - 0.3) / 0.62))
      return [
        thing('table', { from: 'table', options: { width, depth: 0.7 }, place: [0.8, 0.6].map((clear) => ({ ...place, clear })) }),
        chairs(Math.min(set.seats, rows + 2), isAcross ? 2 : 1),
      ]
    })

  const isRound = set.shape === 'round' || (set.shape === 'any' && set.seats < 7 && long - short < 1.2 && dice.chance('round', 0.45))
  const free = [1.1, 0.95, 0.8]
  const both = [free.map(isRound ? round : middle), free.map(isRound ? middle : round)]
  const far = others[0] ?? (where.area > 22 ? main : undefined)
  const isShelf = dice.chance('shelf', 0.35)
  const isAny = set.colors === 'any'
  return {
    arrangements: [...both[0]!, ...(set.shape === 'any' ? both[1]! : []), ...aside].filter(Boolean),
    things: [
      has('dresser', 1) && [
        isShelf
          ? thing('shelf', { from: 'shelf', extra: true, options: { width: 1.2 }, place: walls(main, 0.5) })
          : thing('dresser', { from: 'dresser', extra: true, options: { width: dice.pick('wide', [1, 1.3, 1.6]) }, place: walls(main, 0.5) }),
        !isShelf && thing('vase', { from: 'vase', extra: true, options: { twigs: dice.whole('twigs', 0, 7) }, place: { on: 'dresser', aside: 0.2 } }),
      ],
      !!far && set.corner && [
        Math.min(...far.size) < 3
          ? thing('armchair', {
              from: 'armchair', extra: true,
              place: far.corners.map((place) => ({ ...place, distance: 0.25, clear: 0.6, turn: turn('armchair', 20) })),
            })
          : [
              thing('low-table', {
                from: 'coffeetable', extra: true, options: { shape: 'round', width: 0.6, height: 0.5 },
                place: { within: far.rect, clear: 0.9, turn: far.size[0] > far.size[1] ? 0 : 90 },
              }),
              (['left', 'right'] as const).map((side) =>
                thing(\`armchair-\${side}\`, {
                  from: 'armchair', extra: true, place: { next_to: 'low-table', side, distance: 0.2, facing: 'low-table', turn: turn(side, 20) },
                }),
              ),
              thing('low-rug', { from: 'rug', extra: true, options: { shape: 'round', width: 2.2 }, place: { beneath: 'low-table' } }),
            ],
        far !== main && thing('low-shelf', { from: 'shelf', extra: true, options: { width: 1.2 }, place: walls(far, 0.5) }),
      ],
      thing('floorlamp', { from: 'floorlamp', extra: true, place: [...(far?.corners ?? []), ...main.corners] }),
      ['plant', 'plant-2'].map(
        (name, i) =>
          has(name, 0.9 - i * 0.3) &&
          thing(name, {
            from: 'plant', extra: true, options: { height: step(dice.between(name, 0.7, 1.7), 0.1, 0.7, 1.7) },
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
