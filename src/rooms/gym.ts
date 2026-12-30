/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'How close the machines stand',
  },
  mats: {
    type: 'number',
    minimum: 0.2,
    maximum: 0.8,
    default: 0.4,
    description: 'Share of space for floor exercises',
  },
  mirror: {
    type: 'boolean',
    default: true,
    description: 'Mirrors behind the weights',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const meta = {
  about: 'A gym with running machines, racks of free weights and floor space for stretching',
  roles: ['gym'],
  tags: ['contemporary', 'city'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'How close the machines stand' },
  mats: { type: 'number', minimum: 0.2, maximum: 0.8, default: 0.4, description: 'Share of space for floor exercises' },
  mirror: { type: 'boolean', default: true, description: 'Mirrors behind the weights' },
} as const

export default function gym(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area } = where
  const walls = zones.flatMap(z => z.walls).toSorted((a, b) => b.free - a.free)
  const small = area < 18
  const places = walls.slice(0, 16).map(w => w.place)
  const turn = zones[0]!.size[0] > zones[0]!.size[1] ? 90 : 0
  const cells = roomGrid(zones.map(z => z.rect), {
    width: 1.98 - set.full * 0.55, depth: 3.5 - set.full * 0.6, turn, limit: 50,
  })
  const split = Math.max(1, Math.round(cells.length * (1 - set.mats)))
  const run = (id: string, place: Place[], extra: boolean) =>
    thing(id, { from: 'treadmill', options: { length: small ? 1.65 : 1.9 }, access: 'seat', place, extra })
  const rack = (id: string, extra: boolean) => thing(id, {
    from: 'weights', options: { pairs: small ? 2 : 4, mirror: set.mirror }, extra,
    place: places.map(p => ({ ...p, clear: 0.82 })),
  })
  const mat = (id: string, place: Place[]) => thing(id, {
    from: 'mat', extra: true, place,
  })
  return {
    things: [
      rack('weights', false),
      run('runner', [...cells.slice(0, split).map(c => c.place), ...places].slice(0, 60), false),
      cells.slice(0, split).map(({ place }, i) => run('track-' + i, [place], true)),
      cells.slice(split).map(({ place }, i) => mat('mat-' + i, [place])),
      cells.length < 4 && mat('stretch', [...places, ...zones.flatMap(z => z.corners).slice(0, 42)]),
      Array.from({ length: Math.min(7, Math.floor(area / 29)) }, (_, i) => [
        rack('rack-' + i, true),
        thing('bench-' + i, {
          from: 'bench', access: 'seat', options: { back: false, pads: true, width: 1.2 }, extra: true,
          place: { next_to: 'rack-' + i, side: 'front', distance: 0.85 },
        }),
      ]),
    ],
    look: { values: {
      soft: dice.pick('mats', ['#327780','#5565a1','#934964']),
      accent: dice.pick('trim', ['#d24939','#ee982c','#5fb698']),
    } },
  }
}
`

export default text
