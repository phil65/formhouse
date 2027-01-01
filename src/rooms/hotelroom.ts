/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  beds: {
    type: 'string',
    enum: ['auto', 'single', 'double', 'dormitory'],
    default: 'auto',
    description: 'Automatic gives a dormitory above 48 square metres',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'Extra seating or closer beds',
  },
  desk: {
    type: 'boolean',
    default: true,
    description: 'A writing desk and chair',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const meta = {
  about: 'A hotel bedroom with bedside lamps, a writing desk and luggage, or a dormitory with reading lights',
  roles: ['hotelroom'],
  tags: ['cosy', 'city'],
} as const

export const options = {
  beds: { type: 'string', enum: ['auto', 'single', 'double', 'dormitory'], default: 'auto', description: 'Automatic gives a dormitory above 48 square metres' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'Extra seating or closer beds' },
  desk: { type: 'boolean', default: true, description: 'A writing desk and chair' },
} as const

export default function hotelroom(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { area, zones, windows } = where
  const narrow = Math.min(...zones[0]!.size) < 2.8
  const small = area < 13 || narrow
  const dorm = set.beds === 'dormitory' || (set.beds === 'auto' && area > 48)
  const single = dorm || set.beds === 'single' || (set.beds === 'auto' && small)
  const walls = zones.flatMap(z => z.walls).toSorted((a, b) => b.free - a.free)
  const entry = walls.toSorted((a, b) => b.doors.length - a.doors.length).slice(0, 20).map(w => w.place)
  const sides = walls.slice(0, 20).map(w => w.place)
  const light = windows.slice(0, 12).map(w => ({ under: w.id, distance: 0.14 }))
  const options = { width: single ? 1.04 : 1.74, head: narrow ? 0.8 : dorm ? 0.9 : 1.15 }
  const lamp = (bed: string, side: 'left' | 'right', extra: boolean) => {
    const id = bed + '-' + side
    return [
      thing(id, {
        from: 'nightstand', options: { width: 0.4, book: false }, extra,
        place: ([side, side === 'left' ? 'right' : 'left'] as const).map(s => ({ next_to: bed, side: s, distance: 0.055 })),
      }),
      thing(id + '-lamp', { from: 'tablelamp', options: { height: 0.4 }, extra, place: { on: id } }),
    ]
  }
  const end = dice.chance('end', 0.5) ? 0.1 : 0.9
  const bed = (place: Place) => [
    thing('bed', { from: 'bed', options, place: [{ ...place, along: single ? end : 0.5 }, place] }),
    lamp('bed', 'left', false),
    !single && lamp('bed', 'right', true),
  ]
  const singles = dorm ? roomGrid(zones.map(z => z.rect), {
    width: 2.45 - set.full * 0.5, depth: 3.4 - set.full * 0.45, limit: 21,
    turn: zones[0]!.size[0] > zones[0]!.size[1] ? 90 : 0,
  }) : []
  const lounges = !dorm && area > 25 ? roomGrid(zones.map(z => z.rect), {
    width: 4.6, depth: 4.8, limit: 8,
  }) : []
  return {
    arrangements: [...(narrow ? light : []), ...sides].slice(0, dorm ? 2 : 8).map(bed),
    things: [
      thing('wardrobe', {
        from: 'wardrobe', options: { width: small ? 0.7 : 1.2, mirror: true }, extra: true,
        place: entry.map(p => ({ ...p, clear: 0.66 })),
      }),
      thing('luggage', { from: 'luggage', extra: true, place: [{ next_to: 'wardrobe', side: 'left', distance: 0.1 }, { next_to: 'wardrobe', side: 'right', distance: 0.1 }, ...entry, ...light] }),
      set.desk && [
        thing('desk', { from: 'desk', options: { drawers: 1, width: small ? 0.9 : 1.2, laid: false }, extra: true, place: sides.map(p => ({ ...p, clear: 0.65 })) }),
        thing('chair', { from: 'chair', access: 'seat', extra: true,
          place: [0, 0.18, -0.18].map(aside => ({ next_to: 'desk', side: 'front', turn: 180, distance: 0.05, aside })) }),
      ],
      singles.map(({ place }, i) => [
        thing('single-' + i, { from: 'bed', options, extra: true, place }),
        lamp('single-' + i, 'left', true),
      ]),
      thing('armchair', { from: 'armchair', access: 'seat', extra: true, place: [...light, ...zones.flatMap(z => z.corners).slice(0, 42)] }),
      set.full > 0.3 && thing('tea', { from: 'coffeetable', options: { width: 0.5, shape: 'round' }, extra: true, place: { next_to: 'armchair', side: 'front', distance: 0.26 } }),
      !dorm && thing('rug', { from: 'rug', extra: true, place: { beneath: 'bed' } }),
      lounges.map(({ place }, i) => [
        thing('sofa-' + i, {
          from: 'sofa', options: { width: 1.7 }, access: 'seat', extra: true,
          place: [0,90].map(turn => ({ ...place, turn, clear: 0.1 })),
        }),
        thing('table-' + i, { from: 'coffeetable', extra: true, place: { next_to: 'sofa-' + i, side: 'front', distance: 0.38 } }),
      ]),
    ],
    look: { values: {
      wood: dice.pick('wood', ['#704632','#926343','#b08c64']),
      soft: '#f0e9d8', fabric: dice.pick('seat', ['#557970','#674756','#4f677e']),
      accent: dice.pick('throw', ['#be793b','#a54732','#246572']),
    } },
  }
}
`

export default text
