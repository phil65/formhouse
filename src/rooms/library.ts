/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.72,
    description: 'How many of the walls have books',
  },
  ladder: {
    type: 'boolean',
    default: true,
    description: 'A ladder at the bookcases',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/room'

export const meta = {
  about: 'A library with tall bookcases, a ladder and reading tables with lamps by the windows',
  roles: ['library'],
  tags: ['wood', 'cosy'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.72, description: 'How many of the walls have books' },
  ladder: { type: 'boolean', default: true, description: 'A ladder at the bookcases' },
} as const

export default function library(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area, windows } = where
  const walls = zones
    .flatMap((zone) => zone.walls)
    .toSorted((a, b) => b.free - a.free)
    .slice(0, 16)
  const small = area < 14
  const high = Math.min(2.3, Math.max(1.5, Math.floor((where.high - 0.1) * 10) / 10))
  const width = small ? dice.pick('bay', [0.8, 0.9, 1]) : dice.pick('bay', [1, 1.2, 1.4])
  const shelf = (id: string, place: Place[], extra = true, wide = width) =>
    thing(id, { from: 'shelf', extra, place, options: { width: wide, height: high, boards: 6, full: 0.9 } })
  const read = (id: string, place: Place[], first: boolean): Things => {
    const long = area > 29 ? 1.8 : small ? dice.pick('length', [0.9, 1, 1.1]) : 1.4
    return [
      thing(id, { from: 'table', options: { width: long, depth: small ? 0.65 : 0.85 }, extra: !first, place }),
      Array.from({ length: long > 1.5 ? 4 : 2 }, (_, i) =>
        thing(id + '-chair-' + (i + 1), {
          from: 'chair',
          access: 'seat',
          extra: !first || i > 0,
          place: { around: id, turn: dice.whole(id + i, -5, 5) },
        }),
      ),
      thing(id + '-lamp', {
        from: 'tablelamp',
        options: { base: 'slim', stuff: 'metal', height: 0.4 },
        extra: true,
        place: { on: id },
      }),
      thing(id + '-books', { from: 'books', extra: true, place: { on: id, aside: long * 0.34 } }),
    ]
  }
  const setback = dice.between('setback', 0.51, 0.71)
  const light = (dice.chance('window', 0.5) ? windows : windows.toReversed())
    .slice(0, 14)
    .map(({ id }) => ({ under: id, distance: setback, clear: 0.68 }))
  const middle = zones.map(({ rect, size: [w, d] }) => ({
    within: rect,
    center: true,
    turn: w > d ? 0 : 90,
    clear: 0.51,
  }))
  const firstWidth = Math.min(width, Math.max(0.6, Math.floor((walls[0]?.free ?? 1) * 10) / 10))
  const end = dice.chance('end', 0.5) ? 0 : 1
  const sides = walls.flatMap(({ place }) => [end, 1 - end, 0.5].map((along) => ({ ...place, along, clear: 0.59 })))
  const bays = Math.min(11, Math.ceil(area * (0.1 + set.full * 0.2)))
  // Across the darker end of a big room, runs of adjoining open shelves with an aisle between runs.
  const stacks = zones.slice(0, 2).flatMap((zone, k) => {
    const {
      rect: [x, y],
      size: [w, d],
    } = zone
    if (Math.min(w, d) < 3.8 || w * d < 19 || (!k && zones.length > 1)) return []
    const entrance = where.doors[0]?.id
    const wall = zone.walls.find((one) => entrance && one.doors.includes(entrance))
    const across = wall ? wall.side === 'east' || wall.side === 'west' : w >= d
    const n = Math.min(3, Math.floor(((across ? w : d) - 2) / width))
    const rows = Math.floor(((across ? d : w) - 1.4) / 1.62)
    return Array.from({ length: Math.min(12, n * rows) }, (_, i) => {
      const u = ((i % n) - (n - 1) / 2) * (width + 0.02)
      const v = (Math.floor(i / n) - (rows - 1) / 2) * 1.62
      const a = x + w / 2 + (across ? u : v),
        b = y + d / 2 + (across ? v : u)
      return thing('stack-' + k + '-' + i, {
        from: 'shelf',
        options: { width, height: 1.6, boards: 5, back: false, full: 0.9 },
        extra: true,
        place: { within: [a - 0.5, b - 0.5, a + 0.5, b + 0.5], center: true, turn: across ? 0 : 90 },
      })
    })
  })
  return {
    things: [
      shelf('shelf', sides, false, firstWidth),
      read('table', [...light, ...middle, ...walls.map(({ place }) => ({ ...place, clear: 0.57 }))], true),
      set.ladder &&
        thing('ladder', {
          from: 'ladder',
          options: { height: high - 0.13 },
          extra: true,
          place: [end ? 1 : -1, 0, end ? -1 : 1].map((side) => ({
            next_to: 'shelf',
            side: 'front',
            distance: 0.01,
            aside: side * (firstWidth / 2 - 0.25),
          })),
        }),
      area > 22 && read('second', [...light, ...middle], false),
      area > 54 && read('third', [...middle, ...light], false),
      stacks,
      Array.from({ length: bays - 1 }, (_, i) => shelf('shelf-' + (i + 2), sides)),
    ],
    look: {
      values: {
        wood: dice.pick('wood', ['#603e2b', '#875232', '#ad794b']),
        soft: dice.pick('shade', ['#34705a', '#e3b661', '#7d423a']),
        fabric: dice.pick('leather', ['#70402c', '#315243', '#75363a']),
        era: 'classic',
        cloth: 'leather',
        metal: '#b28c43',
      },
    },
  }
}
`

export default text
