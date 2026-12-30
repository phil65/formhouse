/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  rows: {
    type: 'string',
    enum: ['auto', 'east-west', 'north-south'],
    default: 'auto',
    description: 'Direction of table rows from 50 square metres',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.65,
    description: 'How close the tables stand',
  },
  softSeat: {
    type: 'boolean',
    default: true,
    description: 'An armchair with a side table',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/room'

export const meta = {
  about: 'A cafe with cakes at the counter, little tables in the light and a soft seat in a corner',
  roles: ['cafe'],
  tags: ['city', 'cosy'],
} as const

export const options = {
  rows: { type: 'string', enum: ['auto', 'east-west', 'north-south'], default: 'auto', description: 'Direction of table rows from 50 square metres' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.65, description: 'How close the tables stand' },
  softSeat: { type: 'boolean', default: true, description: 'An armchair with a side table' },
} as const

export default function cafe(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, windows, area } = where
  const walls = zones
    .flatMap((zone) => zone.walls)
    .toSorted((a, b) => b.free - a.free)
    .slice(0, 12)
  const order = dice.whole('wall', 0, Math.max(0, walls.length - 1))
  const serving = [...walls.slice(order), ...walls.slice(0, order)]
  const corners = zones.flatMap((zone) => zone.corners).slice(0, 40)
  const small = area < 14
  const width = small ? 1.15 : Math.max(1.1, Math.min(3, 1.25 + area * 0.024, Math.min(...zones[0]!.size) * 0.58))
  const end = dice.between('along', 0, small ? 0.25 : 0.3)
  const ends = dice.chance('end', 0.5) ? [end, 1 - end] : [1 - end, end]
  const counters = serving.flatMap(({ place }) =>
    [...ends, 0.02, 0.98, 0.5].map((along) => ({ ...place, along, distance: small ? 0.68 : 0.91 })),
  )
  const round = dice.chance('round', 0.65)
  const table = (id: string, place: Place[], first: boolean, flowers = true): Things => [
    thing(id, {
      from: 'table',
      options: { width: small ? 0.7 : 0.8, depth: 0.65, shape: round ? 'round' : 'oblong' },
      place,
      extra: !first,
    }),
    [1, 2].map((n) =>
      thing(id + '-chair-' + n, {
        from: 'chair',
        access: 'seat',
        extra: !first || n === 2,
        place: { around: id, turn: dice.whole(id + n, -7, 7) },
      }),
    ),
    flowers && dice.chance(id + ' flowers', 0.65) &&
      thing(id + '-vase', { from: 'vase', options: { height: 0.11, twigs: 3 }, extra: true, place: { on: id } }),
  ]
  const light: Place[] = (dice.chance('light', 0.5) ? windows : windows.toReversed())
    .slice(0, 12)
    .map(({ id }) => ({ under: id, distance: 0.09, clear: 0.52 }))
  const along = walls.flatMap(({ place }) => ends.map((end) => ({ ...place, along: end, distance: 0.06, clear: 0.4 })))
  // Keep the chairs on the same axis along a row, leaving aisles between rows.
  const across = dice.chance('across', 0.6)
  const side = 2.43 - set.full * 0.55
  const hall = area >= 50
  const eastWest = set.rows === 'auto' ? !across : set.rows === 'east-west'
  const rows = hall
    ? roomGrid(zones.map(zone => zone.rect), {
      width: side - 0.22, depth: side + 0.37, turn: eastWest ? 0 : 90, limit: 22,
    }).map(({ place }) => ({ ...place, clear: 0.42 }))
    : zones
    .flatMap(({ size: [w, d], rect: [x, y] }) => {
      const nx = Math.max(1, Math.floor(w / side))
      const ny = Math.max(1, Math.floor(d / side))
      return Array.from({ length: Math.min(14, nx * ny) }, (_, i): Place => {
        const [a, b] = [i % nx, Math.floor(i / nx)]
        return {
          within: [x + (w * a) / nx, y + (d * b) / ny, x + (w * (a + 1)) / nx, y + (d * (b + 1)) / ny],
          center: true,
          clear: 0.59,
          turn: w > d === across ? 90 : 0,
        }
      })
    })
    .slice(0, 14)
  return {
    arrangements: [counters, counters.toReversed()].map((place) => [
      thing('counter', { from: 'counter', access: 'counter', options: { width }, place }),
      table('table', [...light, ...along, ...rows].slice(0, 60), true),
    ]),
    things: [
      thing('menu', {
        from: 'board',
        options: { width: small ? 0.65 : 1 },
        place: walls.map((wall) => wall.place),
        extra: true,
      }),
      set.softSeat && [
        thing('armchair', {
          from: 'armchair',
          access: 'seat',
          extra: true,
          place: corners.map((p) => ({ ...p, clear: 0.58, distance: 0.1 })),
        }),
        thing('side-table', {
          from: 'coffeetable',
          options: { width: 0.5, shape: 'round', height: 0.5 },
          extra: true,
          place: { next_to: 'armchair', side: 'front', distance: 0.2 },
        }),
      ],
      !small &&
        area < 36 &&
        table(
          'middle',
          zones.map(({ rect }) => ({ within: rect, center: true, clear: 0.49 })),
          false,
        ),
      !small && rows.map((place, i) => table('table-' + (i + 2), [place, ...(i < 3 ? light : [])], false, !hall || i % 5 === 0)),
      thing('palm', { from: 'plant', extra: true, place: corners }),
    ],
    look: {
      values: {
        wood: dice.pick('wood', ['#92583b', '#6c4632', '#bd925f']),
        accent: dice.pick('trim', ['#a5372a', '#267069', '#c89036']),
        fabric: dice.pick('cloth', ['#ce8f59', '#468883', '#9e4451']),
        top: dice.pick('tops', ['marble', 'wood']),
        era: dice.pick('feet', ['modern', 'classic']),
      },
    },
  }
}
`

export default text
