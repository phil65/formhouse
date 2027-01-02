/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  fitted: {
    type: 'boolean',
    default: false,
    description: 'Fit the units to the walls, with returns or an island where there is room',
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

const text: string = `import type { Dice, OptionsOf, OptionValues, P2, Thing, Things, Where, Zone, ZoneWall } from 'formhouse/room'

export const meta = {
  about: 'A kitchen: units with a sink, a stove and a fridge along a wall, and a table where there is room for one',
  roles: ['kitchen'],
  tags: [],
} as const

export const options = {
  fitted: { type: 'boolean', default: false, description: 'Fit the units to the walls, with returns or an island where there is room' },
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

const adjacent = {
  north: ['west', 'east'], east: ['north', 'south'],
  south: ['east', 'west'], west: ['south', 'north'],
} as const

// Measure the wall from the cook's left. The room gives distances from west or south.
function fittedWalls(where: Where, zone: Zone, finish: OptionValues) {
  const [west, south, east, north] = zone.rect
  const offers: { score: number; run: Thing; island: boolean }[] = []
  for (const wall of zone.walls) {
    const { side, length, place } = wall
    const across = side === 'north' || side === 'south'
    const reversed = side === 'south' || side === 'east'
    const [span, depth] = across ? zone.size : [zone.size[1], zone.size[0]]
    if (length < span - 0.02 || length < 2.6 || depth < 1.8) continue
    const alongWall = ([x, y]: P2) => across ? (reversed ? east - x : x - west) : (reversed ? north - y : y - south)
    const fromWall = ([x, y]: P2) => across ? (reversed ? y - south : north - y) : (reversed ? east - x : x - west)
    const obstacles = [...where.doors, ...where.windows.filter(({ sill }) => sill < 0.9)]
    const windows = where.windows.filter((one) => wall.windows.includes(one.id) && one.sill >= 0.9)
    const stops = obstacles.filter((one) => wall.doors.includes(one.id) || wall.windows.includes(one.id))
    const [left, right] = adjacent[side].map((turn) => {
      const wall = zone.walls.find((one) => one.side === turn)
      if (!wall || wall.length < depth - 0.02) return 0
      let length = depth - 0.8
      for (const hole of [...where.doors, ...where.windows]) {
        if (wall.doors.includes(hole.id) || wall.windows.includes(hole.id))
          length = Math.min(length, fromWall(hole.at) - hole.width / 2 - 0.15)
      }
      return step(length - 0.72, 0.1, 0, 3.6)
    }) as [number, number]
    const offer = (kind: 'left' | 'right' | 'both' | 'island' | 'window') => {
      const island = kind === 'island'
      const both = kind === 'both'
      const a = kind === 'left' || both ? left : 0
      const b = kind === 'right' || both ? right : 0
      if ((a && a < 1.2) || (b && b < 1.2)) return
      let available = span
      for (const hole of stops) {
        const at = alongWall(hole.at)
        available = Math.min(available, (b ? span - at : at) - hole.width / 2 - 0.15)
      }
      // A paired island is 1.8 metres shorter than the run until it reaches 2.4 metres.
      const inset = island && span < 4.4 ? 0.22 : 0.02
      const width = step(available - inset, 0.1, 0, 5.5)
      if (width < 2.5 || (both && width < span - 0.13)) return
      if (island && (span < 3.6 || depth < 3.75 || stops.length || where.things.length)) return
      const offset = island || both ? (span - width) / 2 : b ? span - width : 0
      // Adjacent windows share one break. Never wrap a tall cupboard across its end.
      const holes = windows.map((hole): P2 => {
        const at = alongWall(hole.at) - offset
        const half = hole.width / 2 + 0.03
        return [Math.max(0, at - half), Math.min(width, at + half)]
      }).filter(([lo, hi]) => hi > lo)
      const lo = Math.min(...holes.map(([x]) => x))
      const hi = Math.max(...holes.map(([, x]) => x))
      if (holes.length && ((a && lo < 0.4) || (b && hi > width - 0.4))) return
      if (kind === 'window' && !holes.length) return
      const window: OptionValues = holes.length ? {
        window: Math.round((lo + hi) * 50) / 100, windowWidth: Math.max(0.3, Math.ceil((hi - lo) * 100 - 1e-6) / 100),
      } : {}
      const along = island || both ? 0.5 : b ? 1 : 0
      const run = thing('units', {
        from: 'kitchenrun',
        options: { width, ...finish, ...window, ...(a && { left: a }), ...(b && { right: b }), ...(island && { shape: 'paired' }) },
        place: { ...place, along: reversed ? 1 - along : along },
      })
      const score = (island ? 30 : both ? 20 : a || b ? 10 : 0) + (holes.length ? 3 : 0) + width + (a + b) / 2
      offers.push({ score, run, island })
    }
    if (span <= 3.2 && depth >= span && left >= 1.5 && right >= 1.5) offer('both')
    if (left) offer('left')
    if (right) offer('right')
    offer('island')
    if (windows.length) offer('window')
  }
  return offers.toSorted((a, b) => b.score - a.score).slice(0, 6)
}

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
  const fit = set.fitted && where.high >= 2.16
  const options = { ...(set.fronts !== 'any' && { accent: finish }), ...(set.wood !== 'any' && { wood }) }
  const fitted = fit ? liked.flatMap(({ free, place }) => {
    if (free < 2.2) return []
    return [thing('units', {
      from: 'kitchenrun',
      options: {
        width: step(free - 0.1, 0.1, 2.1, 4.8),
        ...options,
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
  const things: Things[] = [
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
  ]
  const offers = fit ? fittedWalls(where, main, options) : []
  const ordinary = [...fitted, ...rows].filter(Boolean)
  return {
    arrangements: offers.length ? [
      ...offers.map(({ run, island }) => island ? run : [run, things]),
      ...ordinary.map((row) => [row, things]),
    ].slice(0, 24) : ordinary.slice(0, 24),
    things: offers.length ? [] : things,
    look: { values: { ...colors, era: dice.pick('era', ['modern', 'classic', 'rustic']), back: dice.pick('back', ['slats', 'rails', 'panel']) } },
    ...(set.paint !== 'none' && { walls: \`plaster:\${set.paint}\` }),
  }
}
`

export default text
