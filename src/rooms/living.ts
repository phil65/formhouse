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

/** The nearest step of an option, between its limits. */
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100
/** Of a part of the room, as someone sees it with the back to one side. */
const seenFrom = (side: Side, [w, d]: readonly [number, number]) => (side === 'north' || side === 'south' ? [w, d] : [d, w]) as [number, number]
const walls = (zone: Zone, more: Place = {}): Place[] => zone.walls.map(({ place }) => ({ ...place, ...more }))
/** Those with most room below their windows first. */
const low = (zone: Zone, more: Place = {}): Place[] =>
  zone.walls.toSorted((a, b) => b.low - a.low).map(({ place }) => ({ ...place, ...more }))

export default function living(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [main, ...others] = where.zones as [Zone, ...Zone[]]
  const turn = (name: string, most = 8) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const isRound = dice.chance('round', 0.3)

  /** Low table, seats and a rug, once the sofa stands. \`side\`: where its back is; \`room\`: from there to the wall across. */
  const group = (sofa: number, room: number, wide: number): Things => {
    const left = set.seats - Math.floor(sofa / 0.65)
    const table = step(isRound ? 0.8 : sofa * 0.55, 0.05, 0.6, 1.3)
    const beside = wide > table + 2.6
    const facing = room > 3.7
    const places = {
      left: { next_to: 'coffeetable', side: 'left', distance: 0.42, facing: 'coffeetable' },
      right: { next_to: 'coffeetable', side: 'right', distance: 0.42, facing: 'coffeetable' },
      across: { next_to: 'coffeetable', side: 'front', distance: 0.5, facing: 'coffeetable' },
    } as const
    const first = dice.pick('first', ['left', 'right'] as const)
    const second = first === 'left' ? 'right' : 'left'
    const order = [...(beside ? [first, second] as const : []), ...(facing ? ['across'] as const : [])]
    return [
      thing('coffeetable', {
        from: 'coffeetable', options: { width: table, shape: isRound ? 'round' : 'oblong' },
        place: [0.42, 0.34].map((distance) => ({ next_to: 'sofa', side: 'front', distance, turn: turn('table', 4) })),
      }),
      order.slice(0, Math.max(0, left)).map((name, i) =>
        thing(\`chair-\${name}\`, {
          from: 'armchair', extra: i > 0,
          place: [places[name], places[second], places.across].map((place) => ({ ...place, turn: turn(name, 14) })),
        }),
      ),
      thing('rug', {
        from: 'rug', extra: true,
        options: { width: step(Math.min(sofa + 0.4, wide - 0.4), 0.1, 1.2, 3.4), depth: step(Math.min(2.3, room - 1), 0.1, 1, 2.3) },
        place: { beneath: 'coffeetable' },
      }),
      has('sidetable', 0.6) && [
        thing('sidetable', {
          from: 'coffeetable', extra: true, options: { width: 0.4, height: 0.5, shape: 'round', laid: false },
          place: [{ next_to: 'sofa', side: second, distance: 0.06 }, { next_to: 'sofa', side: first, distance: 0.06 }],
        }),
        thing('tablelamp', { from: 'tablelamp', extra: true, place: { on: 'sidetable' } }),
      ],
      thing('floorlamp', {
        from: 'floorlamp', extra: true,
        place: [{ next_to: 'sofa', side: first, distance: 0.1 }, { next_to: 'sofa', side: second, distance: 0.1 }, ...main.corners],
      }),
    ]
  }

  const byWall = ({ side, place, low }: ZoneWall): Things | undefined => {
    const [wide, room] = seenFrom(side, main.size)
    const width = step(Math.min(low - 0.1, wide * 0.62, set.seats > 5 ? 2.8 : 2.3), 0.1, 1.3, 3)
    if (low < 1.35 || room < 1.9) return undefined
    return [
      thing('sofa', {
        from: 'sofa', options: { width },
        place: [1.05, 0.8, 0.6].map((clear) => ({ ...place, clear })),
      }),
      group(width, room, wide),
      books(ACROSS[side]),
    ]
  }

  /** The sofa in the middle of a large room, with its back to it; for many two sofas that look at each other. */
  const free = (side: Side): Things | undefined => {
    const [wide, room] = seenFrom(side, main.size)
    if (room < 4.3 || wide < 3.6) return undefined
    const width = step(wide * 0.5, 0.1, 1.6, 2.6)
    const back = { north: 0, east: 270, south: 180, west: 90 }[side]
    return [
      thing('coffeetable', {
        from: 'coffeetable', options: { width: isRound ? 0.8 : 1.2, shape: isRound ? 'round' : 'oblong' },
        place: { center: true, within: main.rect, turn: back },
      }),
      thing('sofa', { from: 'sofa', options: { width }, place: { next_to: 'coffeetable', side: 'behind', distance: 0.42 } }),
      set.seats > 4
        ? thing('sofa-2', { from: 'sofa', options: { width }, place: { next_to: 'coffeetable', side: 'front', distance: 0.42, facing: 'coffeetable' } })
        : (['left', 'right'] as const).map((name) =>
            thing(\`chair-\${name}\`, {
              from: 'armchair', extra: name === 'right',
              place: { next_to: 'coffeetable', side: 'front', distance: 0.5, aside: name === 'left' ? -0.55 : 0.55, facing: 'coffeetable', turn: turn(name, 12) },
            }),
          ),
      thing('rug', { from: 'rug', extra: true, options: { width: step(width + 0.4, 0.1, 1.2, 3.4), depth: 2.4 }, place: { beneath: 'coffeetable' } }),
      books(ACROSS[side]),
      thing('floorlamp', {
        from: 'floorlamp', extra: true,
        place: [{ next_to: 'sofa', side: 'left', distance: 0.1 }, { next_to: 'sofa', side: 'right', distance: 0.1 }, ...main.corners],
      }),
    ]
  }

  /** Where one looks from the sofa: a wide low chest or a shelf. */
  const books = (side: Side): Things => {
    const wall = main.walls.find((one) => one.side === side)
    const isShelf = dice.chance('shelf', 0.6) || (wall?.free ?? 0) < 1.2
    const place = [{ opposite: 'sofa' }, { against: side, within: main.rect }, ...walls(main)]
    return isShelf
      ? thing('shelf', { from: 'shelf', options: { width: step((wall?.free ?? 1) * 0.5, 0.1, 0.6, 1.6) }, place })
      : [
          thing('dresser', {
            from: 'dresser', options: { width: step((wall?.free ?? 1) * 0.6, 0.1, 0.8, 1.8), height: 0.6, rows: 2 }, place,
          }),
          thing('vase', { from: 'vase', extra: true, options: { twigs: dice.whole('twigs', 0, 6) }, place: { on: 'dresser', aside: 0.25 } }),
        ]
  }

  // ---- the other part of a large one
  /** Two chairs with a small table between them. */
  const pair = (zone: Zone): Things => [
    thing('reading-table', {
      from: 'coffeetable', options: { width: 0.6, height: 0.5, shape: 'round' },
      place: [1, 0.8].map((clear) => ({ within: zone.rect, clear, turn: zone.size[0] > zone.size[1] ? 0 : 90 })),
    }),
    (['left', 'right'] as const).map((side) =>
      thing(\`reading-chair-\${side}\`, {
        from: 'armchair', place: { next_to: 'reading-table', side, distance: 0.2, facing: 'reading-table', turn: turn(\`reading \${side}\`, 20) },
      }),
    ),
    thing('reading-shelf', { from: 'shelf', extra: true, options: { width: 1.6 }, place: walls(zone) }),
    thing('reading-lamp', { from: 'floorlamp', extra: true, place: zone.corners }),
    thing('reading-rug', { from: 'rug', extra: true, options: { shape: 'round', width: 2.2 }, place: { beneath: 'reading-table' } }),
  ]
  const alone = (zone: Zone): Things => [
    thing('reading-chair', {
      from: 'armchair',
      place: [...zone.corners, ...low(zone)].map((place) => ({ ...place, distance: 0.3, clear: 0.6, turn: turn('reading', 20) })),
    }),
    thing('reading-table', {
      from: 'coffeetable', extra: true, options: { width: 0.45, height: 0.5, shape: 'round' },
      place: [{ next_to: 'reading-chair', side: 'left', distance: 0.1 }, { next_to: 'reading-chair', side: 'right', distance: 0.1 }],
    }),
    thing('reading-lamp', {
      from: 'floorlamp', extra: true,
      place: [{ next_to: 'reading-chair', side: 'right', distance: 0.05 }, { next_to: 'reading-chair', side: 'left', distance: 0.05 }, ...zone.corners],
    }),
    thing('reading-shelf', { from: 'shelf', extra: true, options: { width: dice.pick('books', [0.8, 1.2, 1.6]) }, place: walls(zone) }),
    thing('reading-rug', { from: 'rug', extra: true, options: { shape: 'round', width: 1.6 }, place: { beneath: 'reading-chair' } }),
  ]
  const reading = (zone: Zone): Things => (Math.min(...zone.size) >= 3 && dice.chance('pair', 0.7) ? pair : alone)(zone)
  const desk = (zone: Zone): Things => [
    thing('desk', {
      from: 'desk', options: { width: step(Math.max(...zone.walls.map(({ low }) => low)) * 0.6, 0.1, 1, 1.6) },
      place: low(zone, { clear: 0.8 }),
    }),
    thing('desk-chair', {
      from: 'chair', place: { next_to: 'desk', side: 'front', distance: 0.02, facing: 'desk', turn: turn('desk', 25) },
    }),
    thing('desk-shelf', { from: 'shelf', extra: true, place: walls(zone) }),
  ]
  const dining = (zone: Zone): Things | undefined => {
    const [wide, deep] = zone.size
    const [long, short] = [Math.max(wide, deep), Math.min(wide, deep)]
    if (short < 2.3) return undefined
    const isRoundOne = long - short < 0.7 && dice.chance('round table', 0.6)
    const width = isRoundOne ? 1.1 : step(long - 1.9, 0.1, 1.2, 1.8)
    return [
      thing('table', {
        from: 'table', options: { width, shape: isRoundOne ? 'round' : 'oblong' },
        place: [0.7, 0.55, 0].map((clear) => ({ within: zone.rect, clear, turn: wide >= deep ? 0 : 90 })),
      }),
      Array.from({ length: isRoundOne || width < 1.5 ? 4 : 6 }, (_, i) =>
        thing(\`table-chair-\${i + 1}\`, { from: 'chair', extra: i > 1, place: { around: 'table', turn: turn(\`seat \${i}\`, 12) } }),
      ),
      has('sideboard', 0.8) && thing('sideboard', { from: 'dresser', extra: true, place: walls(zone, { clear: 0.35 }) }),
    ]
  }
  const kinds = { reading, desk, dining }
  const wishes = (['dining', 'desk', 'reading'] as const)
    .map((kind) => ({ kind, wish: dice.between(kind, 0, 1) + (kind === 'dining' ? 0.3 : 0) }))
    .toSorted((a, b) => b.wish - a.wish)
    .map(({ kind }) => kind)
  // A large room of one part has it where the first group leaves room.
  const parts = others.length ? others : where.area > 24 ? [main] : []
  /** Each of them once. \`turned\`: with other wishes first, for when there is no room for these. */
  const second = (turned: number): Things => {
    if (set.corner !== 'any') return set.corner !== 'none' && parts.slice(0, 1).map(kinds[set.corner])
    const left = new Set(wishes.map((_, at) => wishes[(at + turned) % 3]!))
    return parts.map((zone) => {
      const kind = [...left].find((one) => kinds[one](zone))
      if (kind) left.delete(kind)
      return kind && kinds[kind](zone)
    })
  }

  // ---- what is liked best comes first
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
          from: 'plant', extra: true, options: { height: step(dice.between(name, 0.6, 1.7), 0.1, 0.6, 1.6) },
          place: all.flatMap(({ corners }) => corners).toSorted((a, b) => dice.between(\`\${name} \${b.against} \${b.along}\`, 0, 1) - dice.between(\`\${name} \${a.against} \${a.along}\`, 0, 1)),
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
