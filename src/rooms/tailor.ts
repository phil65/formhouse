/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'Amount of cloth on display',
  },
  fitting: {
    type: 'boolean',
    default: true,
    description: 'A curtained changing booth',
  },
  open: {
    type: 'number',
    minimum: 0,
    maximum: 0.8,
    multipleOf: 0.1,
    default: 0.3,
    description: 'Opening of the curtain',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/room'

export const meta = {
  about: 'A tailor with a sewing machine, a cutting table, cloth by the bolt and a curtained fitting booth',
  roles: ['tailor'],
  tags: ['city', 'cloth'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'Amount of cloth on display' },
  fitting: { type: 'boolean', default: true, description: 'A curtained changing booth' },
  open: { type: 'number', minimum: 0, maximum: 0.8, multipleOf: 0.1, default: 0.3, description: 'Opening of the curtain' },
} as const

export default function tailor(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area, windows } = where
  const walls = zones.flatMap(z => z.walls).toSorted((a,b) => b.free-a.free).slice(0,12)
  const sides = walls.flatMap(w => [0,1,0.5].map(along => ({ ...w.place, along })))
  const light = windows.slice(0,12).map(w => ({ under: w.id, distance: 0.46 }))
  const small = area < 15
  const { turn } = roomAreas({ front: 1, back: 1, side: 1, group: 2, aisle: 1 })
  const tables = roomGrid(zones.map(z => z.rect), { width: 4.1, depth: 4, turn: 90-turn, limit: 6 })
  const bolts = (i: number) => thing(i ? 'cloth-' + i : 'cloth', {
    from: 'clothrack', options: { width: small ? 0.9 : 1.2 }, extra: i > 0, place: sides,
  })
  return {
    things: [
      thing('cut', {
        from: 'table', options: { width: small ? 1.3 : area < 25 ? 1.7 : 2.2, depth: small ? 0.7 : 1, runner: true },
        place: [...tables.map(c => ({ ...c.place, clear: 0.45 })),...sides],
      }),
      thing('machine', { from: 'sewingmachine', place: { on: 'cut', aside: small ? 0 : -0.38 } }),
      thing('seat', { from: 'stool', options: { height: 0.52 }, extra: true, access: 'seat',
        place: { next_to: 'cut', side: 'front', aside: small ? 0 : -0.38, distance: 0.08 } }),
      bolts(0),
      thing('form', { from: 'dressform', options: { fabric: '#dbbf94' }, extra: true, place: [...light,...sides] }),
      set.fitting && thing('curtain', { from: 'fittingbooth', options: { open: set.open }, extra: true,
        place: sides.map(p => ({ ...p, clear: 0.65 })) }),
      thing('mirror', { from: 'mirror', options: { width: 0.6, length: 'full', ledge: false }, extra: true, place: sides }),
      !small && thing('work', { from: 'linen', options: { count: 2 }, extra: true, place: { on: 'cut', aside: 0.41 } }),
      tables.slice(1).map(({ place },i) => [
        thing('table-' + i, { from: 'table', options: { width: 1.6, runner: true }, extra: true, place }),
        thing('fabric-' + i, { from: 'linen', extra: true, place: { on: 'table-' + i } }),
      ]),
      Array.from({ length: Math.min(12, Math.floor(area*set.full/7)) }, (_,i) => bolts(i+1)),
      thing('cart', { from: 'trolley', extra: true, place: sides }),
    ],
    look: { values: {
      wood: dice.pick('frame',['#8a5132','#5a3c31','#c39b69']), metal: '#262323',
      soft: dice.pick('drape',['#96384c','#3e607b','#2d7063']), fabric: '#3e6878',
    } },
  }
}
`

export default text
