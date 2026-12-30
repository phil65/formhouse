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
    default: 0.7,
    description: 'How many tables and casks',
  },
  lit: {
    type: 'boolean',
    default: true,
    description: 'A fire in the hearth',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/room'

export const meta = {
  about: 'A tavern with shared tables, benches, beer on tap and a fire in the hearth',
  roles: ['tavern'],
  tags: ['rustic', 'medieval', 'camp'],
} as const

export const options = {
  rows: { type: 'string', enum: ['auto', 'east-west', 'north-south'], default: 'auto', description: 'Direction of table rows from 50 square metres' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'How many tables and casks' },
  lit: { type: 'boolean', default: true, description: 'A fire in the hearth' },
} as const

export default function tavern(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, windows, area } = where
  const walls = zones
    .flatMap((zone) => zone.walls)
    .toSorted((a, b) => b.free - a.free)
    .slice(0, 12)
  const order = dice.whole('wall', 0, Math.max(0, walls.length - 1))
  const serving = [...walls.slice(order), ...walls.slice(0, order)]
  const corners = zones.flatMap((zone) => zone.corners).slice(0, 48)
  const small = area < 14
  const end = dice.between('along', 0, small ? 0.24 : 0.29)
  const ends = dice.chance('end', 0.5) ? [end, 1 - end] : [1 - end, end]
  const bar = serving.flatMap(({ place }) =>
    [...ends, 0.02, 0.98, 0.5].map((along) => ({ ...place, along, distance: small ? 0.67 : 0.85 })),
  )
  const width = small ? 1.1 : Math.max(1.1, Math.min(3.5, 1.3 + area * 0.028, Math.min(...zones[0]!.size) * 0.59))
  const feast = (id: string, length: number, places: Place[], first: boolean): Things => [
    thing(id, {
      from: 'table',
      options: { width: length, depth: small ? 0.6 : 0.75, runner: dice.chance('cloth ' + id, 0.4) },
      place: places,
      extra: !first,
    }),
    (['front', 'behind'] as const).map((side, i) =>
      thing(id + '-' + side, {
        from: 'bench',
        access: 'seat',
        options: { width: Math.max(0.9, length - 0.2), back: false, frame: 'wood' },
        place: { next_to: id, side, turn: i ? 0 : 180, distance: 0.035 },
        extra: !first || i === 1,
      }),
    ),
    thing(id + '-ale', { from: 'jug', extra: true, place: { on: id } }),
  ]
  // Leave the ends open so one can slide onto a bench from either aisle.
  const hall = area >= 50
  const long = hall && area < 90 ? 1.6 : dice.pick('length', [1.7, 1.9, 2.1])
  const length = small ? dice.pick('short', [1, 1.1, 1.2]) : area < 24 ? 1.5 : long
  const light: Place[] = (dice.chance('light', 0.5) ? windows : windows.toReversed())
    .slice(0, 10)
    .map(({ id }) => ({ under: id, distance: 0.2, clear: small ? 0.53 : 1.04 }))
  const along = walls.flatMap(({ place }) =>
    [...ends, 0.5].map((along) => ({ ...place, along, distance: 0.2, clear: small ? 0.53 : 1.04 })),
  )
  const middle = zones.map(({ rect, size: [w, d] }) => ({
    within: rect,
    center: true,
    turn: w > d ? 0 : 90,
    clear: 0.6,
  }))
  const eastWest = set.rows === 'auto' ? zones[0]!.size[0] > zones[0]!.size[1] : set.rows === 'east-west'
  const rows = hall
    ? roomGrid(zones.map(zone => zone.rect), {
      width: length + 1.14 - set.full * 0.44, depth: 2.6 - set.full * 0.5,
      turn: eastWest ? 0 : 90, limit: 17,
    }).map(({ place }) => ({ ...place, clear: 0.37 }))
    : zones
    .flatMap(({ rect: [x, y], size: [w, d] }) => {
      const across = w > d
      const nx = Math.max(1, Math.floor(w / (across ? 3.1 : 2.55)))
      const ny = Math.max(1, Math.floor(d / (across ? 2.55 : 3.1)))
      return Array.from({ length: Math.min(12, nx * ny) }, (_, i): Place => {
        const [a, b] = [i % nx, Math.floor(i / nx)]
        return {
          within: [x + (w * a) / nx, y + (d * b) / ny, x + (w * (a + 1)) / nx, y + (d * (b + 1)) / ny],
          center: true,
          turn: across ? 0 : 90,
          clear: 0.49,
        }
      })
    })
    .slice(0, 12)
  const main = [...(area > 35 ? rows : middle), ...light, ...along, ...light.map((p) => ({ ...p, clear: 0.53 }))].slice(
    0,
    60,
  )
  const counter = (place: Place[]) =>
    thing('bar', { from: 'counter', access: 'counter', options: { width, service: 'bar' }, place })
  // In a narrow taproom a bench fits along one wall only. Set the table first and serve from the other end.
  const short = Math.min(length, small ? 1 : 1.4)
  return {
    arrangements: [
      [counter(bar), feast('table', length, main, true)],
      [counter(bar.toReversed()), feast('table', length, main, true)],
      ...walls.slice(0, 6).map(({ place }) => [
        feast(
          'table',
          short,
          [0.5, ...ends].map((along) => ({ ...place, along, distance: 0.18, clear: 0.55 })),
          true,
        ),
        counter(bar),
      ]),
    ],
    things: [
      thing('hearth', {
        from: 'hearth',
        options: { width: small ? 0.95 : area < 26 ? 1.25 : 1.75, lit: set.lit },
        extra: true,
        place: walls.map(({ place }) => ({ ...place, clear: 0.52 })),
      }),
      // A window bench can stand by itself when the aisle is too narrow for another table.
      !small &&
        area < 35 &&
        set.full > 0.25 && [
          thing('window-bench', {
            from: 'bench',
            access: 'seat',
            extra: true,
            options: { width: 1.3, back: true, frame: 'wood' },
            place: light.map((p) => ({ ...p, distance: 0.16, clear: 0.86 })),
          }),
          thing('window-table', {
            from: 'table',
            options: { width: 1.4, depth: 0.65 },
            extra: true,
            place: { next_to: 'window-bench', side: 'front', distance: 0.04 },
          }),
          thing('window-ale', { from: 'jug', extra: true, place: { on: 'window-table' } }),
        ],
      area >= 35 &&
        rows
          .slice(0, hall ? rows.length : Math.ceil(rows.length * (0.5 + set.full / 2)))
          .map((place, i) => feast('table-' + (i + 2), length, [place], false)),
      ['left', 'right'].slice(0, set.full > 0.4 ? 2 : 1).map((side, i) =>
        thing('barrel-' + side, {
          from: 'barrel',
          options: { height: dice.between(side, 0.64, 0.89) },
          extra: true,
          place: [{ next_to: 'bar', side: i ? 'right' : 'left', distance: 0.05 }, ...corners],
        }),
      ),
      width > 1.55 &&
        [-1, 1].map((side) =>
          thing(side < 0 ? 'stool-left' : 'stool-right', {
            from: 'stool',
            access: 'seat',
            extra: true,
            place: { next_to: 'bar', side: 'front', aside: side * (width / 2 - 0.23), distance: 0.12 },
          }),
        ),
    ],
    look: {
      values: {
        era: 'rustic',
        wood: dice.pick('oak', ['#734428', '#92532e', '#895d3a']),
        soft: dice.pick('linen', ['#a43e2c', '#f0c77c', '#4d6852']),
      },
    },
  }
}
`

export default text
