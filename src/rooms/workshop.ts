/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  trade: {
    type: 'string',
    enum: ['wood', 'smith', 'potter', 'bicycle'],
    default: 'wood',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.65,
    description: 'How many work places and stores',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/room'

export const meta = {
  about: 'A workshop with tools over the bench, a machine for the trade and space to assemble work in daylight',
  roles: ['workshop'],
  tags: ['industrial', 'wood', 'metal'],
} as const

export const options = {
  trade: { type: 'string', enum: ['wood', 'smith', 'potter', 'bicycle'], default: 'wood' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.65, description: 'How many work places and stores' },
} as const

export default function workshop(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area, windows } = where
  const { trade, full } = set
  const walls = zones
    .flatMap((zone) => zone.walls)
    .toSorted((a, b) => b.free - a.free)
    .slice(0, 16)
  const small = area < 14
  const width = Math.max(1.2, Math.min(walls[0]?.free ?? 1.2, small ? 1.4 : dice.between('width', 1.65, 2.38)))
  const end = dice.between('end', 0, 0.33)
  const ends = dice.chance('side', 0.5) ? [end, 1 - end] : [1 - end, end]
  const order = dice.whole('wall', 0, Math.max(0, walls.length - 1))
  const sides = [...walls.slice(order), ...walls.slice(0, order)].flatMap(({ place }) =>
    ends.map((along) => ({ ...place, along, clear: 0.84 })),
  )
  const spare = walls.map(({ place }) => ({ ...place, clear: 0.54 }))
  const light = (dice.chance('light', 0.5) ? windows : windows.toReversed())
    .slice(0, 12)
    .map(({ id }) => ({ under: id, distance: 0.52, clear: 0.7 }))
  const bench = (id: string, w: number, machine: boolean, place: Place[], first = false): Things => [
    thing(id, { from: 'workbench', options: { width: w, trade, machine }, place, extra: !first }),
    machine &&
      thing(id + '-tools', { from: 'tools', options: { width: Math.min(w, 1.8) }, extra: true, place: { above: id } }),
    (trade !== 'smith' || !machine) &&
      thing(id + '-stool', {
        from: 'stool',
        access: 'seat',
        options: { height: 0.58 },
        extra: true,
        place: {
          next_to: id,
          side: 'front',
          distance: 0.16,
          aside: machine && trade === 'potter' ? 0.37 - w / 2 : w * 0.21,
        },
      }),
  ]
  const stations = zones
    .flatMap(({ rect: [x, y], size: [w, d] }) => {
      const nx = Math.max(1, Math.floor(w / 3.5))
      const ny = Math.max(1, Math.floor(d / 3.5))
      return Array.from({ length: Math.min(10, nx * ny) }, (_, i): Place => {
        const [a, b] = [i % nx, Math.floor(i / nx)]
        return {
          within: [x + (w * a) / nx, y + (d * b) / ny, x + (w * (a + 1)) / nx, y + (d * (b + 1)) / ny],
          center: true,
          clear: 0.76,
          turn: w > d ? 0 : 90,
        }
      })
    })
    .slice(0, 10)
  const count = Math.ceil((full * area) / 11)
  return {
    things: [
      bench('bench', width, true, [...sides, ...spare, ...light], true),
      trade === 'smith' &&
        thing('forge', { from: 'hearth', options: { width: small ? 1 : 1.55 }, extra: true, place: spare }),
      !small && bench('finishing', 1.45, false, [...light, ...sides]),
      area > 20 &&
        stations
          .slice(0, count)
          .map((p, i) =>
            bench('assembly-' + (i + 1), area > 35 ? 2.2 : 1.5, false, [p, { ...p, turn: p.turn ? 0 : 90 }]),
          ),
      area > 38 && bench('apprentice', width, true, [...sides, ...spare]),
      Array.from({ length: Math.min(5, count + 1) }, (_, i) =>
        thing('drawers-' + (i + 1), {
          from: 'dresser',
          extra: true,
          options: { width: small ? 0.8 : 1.2, height: 0.8, rows: 4 },
          place: [...spare, ...sides],
        }),
      ),
      (trade === 'potter' || trade === 'smith') &&
        thing('water', { from: 'barrel', extra: true, place: zones.flatMap((zone) => zone.corners).slice(0, 60) }),
    ],
    look: {
      values: {
        wood: dice.pick('wood', ['#925e39', '#b47a48', '#ce9e62']),
        accent: dice.pick('paint', ['#326e69', '#ad4829', '#366382', '#d4a044']),
        metal: '#393d40',
        era: 'rustic',
      },
    },
  }
}
`

export default text
