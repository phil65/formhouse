/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.75,
    description: 'Extent of drawer walls',
  },
  bottles: {
    type: 'boolean',
    default: true,
    description: 'Amber jars above the drawers',
  },
  waiting: {
    type: 'boolean',
    default: true,
    description: 'Seats by the window',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/room'

export const meta = {
  about: 'An apothecary with labelled drawers behind a long dispensing counter, scales and a waiting bench',
  roles: ['pharmacy'],
  tags: ['city', 'victorian'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.75, description: 'Extent of drawer walls' },
  bottles: { type: 'boolean', default: true, description: 'Amber jars above the drawers' },
  waiting: { type: 'boolean', default: true, description: 'Seats by the window' },
} as const

export default function pharmacy(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, windows, area } = where
  const walls = zones.flatMap(z => z.walls).toSorted((a,b) => b.free-a.free).slice(0,12)
  const sides = walls.map(w => w.place)
  const small = area < 15
  const width = Math.min(1.1 + area*0.079,small ? 1.3 : 6)
  // Place the counter first so its working side keeps a passage past the drawers.
  const row = walls.flatMap(w => [0.5,0.08,0.92].map(along => ({ against: w.side, along, distance: 1.52 })))
  const drawers = Math.min(16, Math.ceil(area*(0.054 + 0.064*set.full)))
  const columns = small ? 3 : width < 3.2 ? 4 : 5
  const span = columns*0.26+0.125
  const bays = Math.max(1,Math.floor(width/span))
  const counter = (length: number) => thing('counter', {
    from: 'counter', access: 'counter', options: { width: length, service: 'shop' },
    place: [...row,...sides.flatMap(p => [0.05,0.95].map(along => ({ ...p, along, distance: 0.76 })))],
  })
  return {
    arrangements: [[counter(width)],[counter(1.1)]],
    things: [
      thing('scales', { from: 'scales', extra: true, place: { on: 'counter' } }),
      Array.from({ length: drawers }, (_,i) => thing(i ? 'drawers-' + (i+1) : 'drawers', {
        from: 'apothecary', options: { columns, bottles: set.bottles }, extra: i > 0,
        place: [
          ...(i < bays ? [{ next_to: 'counter', side: 'behind' as const, distance: 0.91, aside: (i-(bays-1)/2)*span }] : []),
          ...sides.flatMap(p => [0,1,0.5].map(along => ({ ...p, along }))),
        ],
      })),
      set.waiting && thing('bench', {
        from: 'bench', access: 'seat', extra: true, options: { width: small ? 1 : 1.6, back: false, pads: true },
        place: [...windows.slice(0,12).map(w => ({ under: w.id, distance: 0.1 })),...sides],
      }),
      thing('cart', { from: 'trolley', extra: true, place: sides }),
      thing('plant', { from: 'plant', extra: true, place: zones.flatMap(z => z.corners).slice(0,40) }),
    ],
    look: { values: { wood: dice.pick('cabinet',['#614132','#976340','#426354']), accent: '#236e66', metal: '#3e332e' } },
  }
}
`

export default text
