/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'Number of working stations',
  },
  arch: {
    type: 'boolean',
    default: true,
    description: 'Round headed mirrors',
  },
  waiting: {
    type: 'boolean',
    default: true,
    description: 'A waiting bench and reading matter',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const meta = {
  about: 'A barber with hydraulic chairs facing mirrors and wash basins and a bench to wait by the window',
  roles: ['barber'],
  tags: ['city', 'midcentury'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'Number of working stations' },
  arch: { type: 'boolean', default: true, description: 'Round headed mirrors' },
  waiting: { type: 'boolean', default: true, description: 'A waiting bench and reading matter' },
} as const

export default function barber(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, windows, area } = where
  const walls = zones.flatMap(z => z.walls).toSorted((a,b) => b.free-a.free).slice(0,12)
  const width = area < 15 ? 0.9 : 1.2
  const count = Math.min(12, Math.max(1, Math.floor(area/(12-5*set.full))))
  const along = dice.chance('start',0.5) ? 0.05 : 0.95
  const row = walls.flatMap(w => [0.5,along,1-along].map(at => ({ ...w.place, along: at, clear: 1.24 })))
  const sides = walls.map(w => w.place)
  const station = (i: number, reverse = false) => {
    const id = i ? 'basin-' + (i+1) : 'basin'
    const last = i === 1 ? 'basin' : 'basin-' + i
    const beside: Place[] = (['left','right'] as const).map(side => ({ next_to: last, side, distance: 0.2, clear: 1.18 }))
    return [
      thing(id, {
        from: 'washstand', options: { width, arch: set.arch }, extra: i > 0,
        place: i ? [...beside,...row] : reverse ? [...row.toReversed(),...sides] : [...row,...sides],
      }),
      thing(i ? 'chair-' + (i+1) : 'chair', {
        from: 'barberchair', access: 'seat', extra: i > 0,
        place: [0.28,0.08].map(distance => ({ next_to: id, side: 'front', distance, turn: 180 })),
      }),
    ]
  }
  return {
    arrangements: [station(0),station(0,true)],
    things: [
      set.waiting && thing('waiting', {
        from: 'bench', access: 'seat', extra: true, options: { width: area < 16 ? 1 : 1.6, pads: true, back: false },
        place: [...windows.slice(0,12).map(w => ({ under: w.id, distance: 0.14 })),...sides],
      }),
      Array.from({ length: count-1 }, (_,i) => station(i+1)),
      set.waiting && thing('magazines', { from: 'books', extra: true, place: { on: 'waiting', aside: 0.32 } }),
      thing('cart', { from: 'trolley', extra: true, place: sides }),
      thing('palm', { from: 'plant', extra: true, place: zones.flatMap(z => z.corners).slice(0,40) }),
    ],
    look: { values: {
      fabric: dice.pick('leather',['#932f2d','#235a57','#34333c']), metal: '#c5c6c1',
      wood: dice.pick('veneer',['#734931','#a96840','#426160']), accent: '#e8b168',
    } },
  }
}
`

export default text
