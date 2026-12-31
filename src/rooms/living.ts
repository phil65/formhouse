/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  seats: {
    type: 'integer',
    minimum: 2,
    maximum: 9,
    default: 4,
    description: 'Around the low table, as far as there is room',
  },
  corner: {
    type: 'string',
    enum: ['any', 'reading', 'desk', 'dining', 'none'],
    default: 'any',
    description: 'What is in the other part of a large one',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much else there is: lamps, plants, a dresser',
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

const text: string = `import type { Dice, OptionsOf, Place, Side, Things, Where, Zone, ZoneWall } from 'formhouse/room'

export const meta = {
  about: 'A living room: a sofa, a low table and seats; a large one also has a corner to read, to work or to eat',
  roles: ['living'],
  tags: [],
} as const

export const options = {
  seats: { type: 'integer', minimum: 2, maximum: 9, default: 4, description: 'Around the low table, as far as there is room' },
  corner: { type: 'string', enum: ['any', 'reading', 'desk', 'dining', 'none'], default: 'any', description: 'What is in the other part of a large one' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is: lamps, plants, a dresser' },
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
const SIDES = ['north', 'west', 'south', 'east'] as const
const ACROSS: Record<Side, Side> = { north: 'south', south: 'north', east: 'west', west: 'east' }

const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100
const seenFrom = (side: Side, [w, d]: readonly [number, number]) =>
  (side === 'north' || side === 'south' ? [w, d] : [d, w]) as [number, number]
const walls = (zone: Zone, more: Place = {}): Place[] => zone.walls.map(({ place }) => ({ ...place, ...more }))

export default function living(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [main, ...others] = where.zones as [Zone, ...Zone[]]
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const shape = dice.chance('round', 0.3) ? 'round' : 'oblong'
  const seats = Math.min(set.seats, 8)

  /** Where one looks from the sofa: a wide low chest or a shelf. */
  const books = (side: Side): Things => {
    const wall = main.walls.find((one) => one.side === side)
    const isShelf = dice.chance('shelf', 0.6) || (wall?.free ?? 0) < 1.2
    const place = [{ opposite: 'sofa' }, { against: side, within: main.rect }, ...walls(main)]
    return isShelf
      ? thing('shelf', { from: 'shelf', options: { width: step((wall?.free ?? 1) * 0.5, 0.1, 0.6, 1.6) }, place })
      : [
          thing('dresser', {
            from: 'dresser',
            options: { width: step((wall?.free ?? 1) * 0.6, 0.1, 0.8, 1.8), height: 0.6, rows: 2 },
            place,
          }),
          thing('vase', { from: 'vase', extra: true, options: { twigs: dice.whole('twigs', 0, 6) }, place: { on: 'dresser', aside: 0.25 } }),
        ]
  }

  const byWall = ({ side, place, low }: ZoneWall): Things | undefined => {
    const [, room] = seenFrom(side, main.size)
    if (low < 1.35 || room < 1.9) return undefined
    return [
      suite('seating', { place, options: { seats, shape, tidy: set.tidy, full: set.full } }),
      books(ACROSS[side]),
    ]
  }

  const free = (side: Side): Things | undefined => {
    const [wide, room] = seenFrom(side, main.size)
    if (room < 4.3 || wide < 3.6) return undefined
    const back = { north: 0, east: 270, south: 180, west: 90 }[side]
    return [
      suite('seating', {
        place: { center: true, within: main.rect, turn: back },
        options: { seats, shape, free: true, tidy: set.tidy, full: set.full },
      }),
      books(ACROSS[side]),
    ]
  }

  // ---- the other part of a large living room, built from stock suites
  // Keep secondary suite required so \`arrange\` tries the \`turned\` fallback corners when the first wish doesn't fit.
  const reading = (zone: Zone): Things => [
    suite('reading', {
      place: { within: zone.rect },
      prefix: 'reading',
      options: { seats: Math.min(...zone.size) >= 3 && dice.chance('pair', 0.7) ? 2 : 1, tidy: set.tidy },
    }),
    thing('reading-shelf', { from: 'shelf', extra: true, options: { width: dice.pick('books', [0.8, 1.2, 1.6]) }, place: walls(zone) }),
  ]
  const desk = (zone: Zone): Things => [
    suite('desk', {
      place: { within: zone.rect },
      prefix: 'desk',
      options: { width: step(Math.max(...zone.walls.map(({ low }) => low)) * 0.6, 0.1, 1, 1.6), tidy: set.tidy },
    }),
    thing('desk-shelf', { from: 'shelf', extra: true, place: walls(zone) }),
  ]
  const dining = (zone: Zone): Things | undefined => {
    const [wide, deep] = zone.size
    if (Math.min(wide, deep) < 2.3) return undefined
    const [long, short] = [Math.max(wide, deep), Math.min(wide, deep)]
    const isRoundOne = long - short < 0.7 && dice.chance('round table', 0.6)
    return [
      suite('dining', {
        place: { within: zone.rect },
        prefix: 'table',
        options: { seats: isRoundOne || long < 3.4 ? 4 : 6, shape: isRoundOne ? 'round' : 'oblong', tidy: set.tidy },
      }),
      has('sideboard', 0.8) && thing('sideboard', { from: 'dresser', extra: true, place: walls(zone, { clear: 0.35 }) }),
    ]
  }
  const kinds = { reading, desk, dining }
  const wishes = (['dining', 'desk', 'reading'] as const)
    .map((kind) => ({ kind, wish: dice.between(kind, 0, 1) + (kind === 'dining' ? 0.3 : 0) }))
    .toSorted((a, b) => b.wish - a.wish)
    .map(({ kind }) => kind)
  const parts = others.length ? others : where.area > 24 ? [main] : []
  const second = (turned: number): Things => {
    if (set.corner !== 'any') return set.corner !== 'none' && parts.slice(0, 1).map(kinds[set.corner])
    const left = new Set(wishes.map((_, at) => wishes[(at + turned) % 3]!))
    return parts.map((zone) => {
      const kind = [...left].find((one) => kinds[one](zone))
      if (kind) left.delete(kind)
      return kind && kinds[kind](zone)
    })
  }

  const liked = [
    ...main.walls.map((wall) => ({
      good: Math.min(wall.low, 3) - (wall.doors.length ? 0.8 : 0) + dice.between(wall.side, 0, 2.2),
      things: byWall(wall),
    })),
    ...SIDES.map((side) => ({ good: Math.min(...main.size) * 0.55 + dice.between(\`free \${side}\`, 0, 2.2), things: free(side) })),
  ]
    .filter(({ things }) => things)
    .toSorted((a, b) => b.good - a.good)
  const all = [main, ...others]
  const { paint, colors } = set
  const isAny = colors === 'any'
  return {
    arrangements: [0, 1, 2].flatMap((turned) => liked.map(({ things }) => [things, second(turned)])).slice(0, 24),
    things: ['plant', 'plant-2', 'plant-3'].map(
      (name, i) =>
        has(name, 0.9 - i * 0.25) &&
        thing(name, {
          from: 'plant',
          extra: true,
          options: { height: step(dice.between(name, 0.6, 1.7), 0.1, 0.6, 1.6) },
          place: all
            .flatMap(({ corners }) => corners)
            .toSorted(
              (a, b) => dice.between(\`\${name} \${b.against} \${b.along}\`, 0, 1) - dice.between(\`\${name} \${a.against} \${a.along}\`, 0, 1),
            ),
        }),
    ),
    look: {
      values: {
        ...COLORS[isAny ? dice.pick('colors', KINDS) : colors],
        era: dice.pick('era', ['modern', 'modern', 'classic', 'rustic']),
        cloth: dice.pick('cloth', ['fabric', 'fabric', 'velvet', 'leather']),
      },
    },
    ...(paint !== 'none' && { walls: \`plaster:\${paint}\` }),
  }
}
`

export default text
