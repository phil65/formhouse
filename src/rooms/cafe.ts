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
    description: 'An armchair with a side table or a lounge in a hall',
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
  softSeat: { type: 'boolean', default: true, description: 'An armchair with a side table or a lounge in a hall' },
} as const

export default function cafe(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, windows, area } = where
  const look = {
    values: {
      wood: dice.pick('wood', ['#92583b', '#6c4632', '#bd925f']),
      accent: dice.pick('trim', ['#a5372a', '#267069', '#c89036']),
      fabric: dice.pick('cloth', ['#ce8f59', '#468883', '#9e4451']),
      top: dice.pick('tops', ['marble', 'wood']),
      era: dice.pick('feet', ['modern', 'classic']),
    },
  }
  if (area >= 50) return { things: hall(where, dice, set), look }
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
  const tableWidth = small ? 0.7 : 0.8
  const table = (id: string, place: Place[], first: boolean): Things => [
    thing(id, {
      from: 'table',
      options: { width: tableWidth, depth: round ? tableWidth : 0.65, shape: round ? 'round' : 'oblong' },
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
    dice.chance(id + ' flowers', 0.65) &&
      thing(id + '-vase', { from: 'vase', options: { bodyHeight: 0.11, twigs: 3 }, extra: true, place: { on: id } }),
  ]
  const light: Place[] = (dice.chance('light', 0.5) ? windows : windows.toReversed())
    .slice(0, 12)
    .map(({ id }) => ({ under: id, distance: 0.09, clear: 0.52 }))
  const along = walls.flatMap(({ place }) => ends.map((end) => ({ ...place, along: end, distance: 0.06, clear: 0.4 })))
  // Keep the chairs on the same axis along a row, leaving aisles between rows.
  const across = dice.chance('across', 0.6)
  const side = 2.43 - set.full * 0.55
  const rows = zones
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
          options: { width: 0.5, shape: 'round', topHeight: 0.5 },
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
      !small && rows.map((place, i) => table('table-' + (i + 2), [place, ...(i < 3 ? light : [])], false)),
      thing('palm', { from: 'plant', extra: true, place: corners }),
    ],
    look,
  }
}

// Keep the ends for the coffee bar and the lounge. A window seat looks along the wall.
function hall(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { front, back, edges, middle, wings, turn } = roomAreas({ front: 3.2, back: 3.6, side: 2.2, aisle: 1.15, group: 2.6 })
  const walls = where.zones.flatMap(z => z.walls).slice(0, 14)
  const width = Math.max(1.1, Math.min(5.6, back.length * 0.62, 2.3 + where.area * 0.018))
  const counters = [back.place, ...walls.map(w => w.place)].flatMap(p =>
    [0.5, 0.12, 0.88].map(along => ({ ...p, along, distance: 1.64 })))
  const table = (id: string, place: Place[], seats: number, first = false): Things => [
    thing(id, {
      from: 'table', extra: !first, place,
      options: { width: seats === 6 ? 2.2 : seats === 4 ? 1.6 : 0.8, depth: 0.8, shape: seats === 2 ? 'round' : 'oblong' },
    }),
    Array.from({ length: seats }, (_, i) => thing(id + '-chair-' + (i + 1), {
      from: 'chair', access: 'seat', extra: !first || i > 0,
      place: { around: id, turn: dice.whole(id + i, -6, 6) },
    })),
  ]
  const [bright, quiet] = edges
  const windows = where.windows.slice(0, 12).map(w => ({ under: w.id, distance: 0.22, turn: 90 }))
  const along = (i: number, n: number) => (i + 0.5) / n
  const pairs = bright ? Math.min(4, Math.ceil(bright.length / 2.55)) : 1
  const benches = quiet ? Math.min(3, Math.floor(quiet.length / 2.55)) : 0
  const axis = set.rows === 'auto' ? turn : set.rows === 'east-west' ? 0 : 90
  const narrow = front.length < 4.6
  const groups = roomGrid([...middle, ...wings], {
    width: narrow ? 2.3 : 3.35 - set.full * 0.64, depth: narrow ? 2.3 : 3.55 - set.full * 0.7,
    turn: axis, limit: 6,
  })
  // In a narrow room the first pair occupies a bay of the middle row.
  const row = narrow ? groups.slice(1) : groups
  const long = dice.whole('long table', 0, Math.max(0, Math.min(2, row.length-1)))
  const end = dice.chance('sofa', 0.5) ? 0.05 : 0.95
  return [
    thing('counter', { from: 'counter', access: 'counter', options: { width }, place: counters }),
    thing('wash', {
      from: 'kitchenrun', extra: true, options: { width: 2.4, equipment: 'washing', fridge: false, upper: false },
      place: { next_to: 'counter', side: 'behind', distance: 0.96 },
    }),
    thing('menu', { from: 'board', extra: true, place: [back.place, ...walls.map(w => w.place)] }),
    [-1, 1].flatMap(sign => [0.3, 0.43].map((share, i) => width * share > 0.6 && (!i || width > 4.7) &&
      thing('stool-' + sign + '-' + i, {
        from: 'stool', access: 'seat', extra: true, place: { next_to: 'counter', side: 'front', aside: sign * width * share, distance: 0.12 },
      }))),
    set.softSeat && [end, 1-end].slice(0, front.length > 8 ? 2 : 1).map((along, i) => {
      const id = 'sofa-' + i
      return [
        thing(id, {
          from: 'sofa', options: { width: 1.9 }, access: 'seat', extra: true,
          place: [{ ...front.place, along, clear: 1.3 }, { ...front.place, clear: 1.1 }],
        }),
        thing(id + '-coffee', { from: 'coffeetable', extra: true, place: { next_to: id, side: 'front', distance: 0.38 } }),
        thing(id + '-seat', {
          from: 'armchair', access: 'seat', extra: true,
          place: { next_to: id + '-coffee', side: 'front', distance: 0.3, turn: 170 },
        }),
      ]
    }),
    set.softSeat && thing('divider', {
      from: 'cubes', options: { columns: 4, rows: 2, inserts: 'below' }, extra: true,
      place: (['left','right'] as const).map(side => ({ next_to: 'sofa-0-coffee', side, turn: 90, distance: 0.16 })),
    }),
    thing('palm', { from: 'plant', extra: true, place: where.zones.flatMap(z => z.corners).slice(0, 40) }),
    Array.from({ length: pairs }, (_, i) => table(i ? 'window-' + i : 'table', [
      ...(bright ? [{ ...bright.place, along: along(i,pairs), distance: 0.26, turn: 90 }] : []),
      ...windows, ...(!i ? [...groups.map(g => g.place), ...walls.map(w => w.place)] : []),
    ], 2, !i)),
    quiet && Array.from({ length: benches }, (_, i) => {
      const id = 'bench-' + i
      return [
        thing(id, {
          from: 'bench', access: 'seat', options: { width: 2.4, pads: true }, extra: true,
          place: { ...quiet.place, along: benches === 1 ? 0.5 : i / (benches-1), clear: 1.28 },
        }),
        [-1,1].map(side => [
          thing(id + '-table-' + side, {
            from: 'table', options: { width: 0.8, depth: 0.65 }, extra: true,
            place: { next_to: id, side: 'front', aside: side*0.57, distance: 0.06 },
          }),
          thing(id + '-chair-' + side, {
            from: 'chair', access: 'seat', extra: true,
            place: { next_to: id + '-table-' + side, side: 'front', distance: 0.04, turn: 180 },
          }),
        ]),
      ]
    }),
    row.map(({ place, zone }, i) => {
      const across = set.rows === 'auto' && zone % 2 === 1
      const spot = across ? { ...place, turn: 90-axis } : place
      const shared = !narrow && i%3 === long
      return [
        table('table-' + (i+2), [spot], shared ? 6 : 4),
        (shared || (narrow && i === 0)) && thing('pendant-' + i, {
          from: 'pendant', options: { lights: 3, drop: 0.75 }, place: spot, extra: true,
        }),
      ]
    }),
    row.slice(0, 2).map((_, i) => thing('flowers-' + i, {
      from: 'vase', options: { bodyHeight: 0.15, twigs: 3 }, extra: true, place: { on: 'table-' + (i+2) },
    })),
  ]
}
`

export default text
