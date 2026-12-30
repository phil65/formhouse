/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.7,
    description: 'Machines per bank',
  },
  stacked: {
    type: 'boolean',
    default: true,
    description: 'Dryers above the washers on the first wall',
  },
  folding: {
    type: 'boolean',
    default: true,
    description: 'Tables for folding clothes',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/room'

export const meta = {
  about: 'A coin laundry with rows of washers and dryers, benches and tables to fold linen',
  roles: ['laundry'],
  tags: ['city', 'industrial'],
} as const

export const options = {
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.7, description: 'Machines per bank' },
  stacked: { type: 'boolean', default: true, description: 'Dryers above the washers on the first wall' },
  folding: { type: 'boolean', default: true, description: 'Tables for folding clothes' },
} as const

export default function laundry(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, windows, area } = where
  const walls = zones.flatMap(z => z.walls).toSorted((a,b) => b.free-a.free).slice(0,12)
  const sides = walls.map(w => w.place)
  const start = dice.chance('side',0.5) ? 0 : 1
  const row = [...new Set(walls.map(w => w.side))].flatMap(against =>
    [start,1-start,0.5].map(along => ({ against, along, clear: 0.3 })))
  const count = Math.min(32, Math.max(2, Math.floor(area*(0.24+0.23*set.full))))
  const machine = (i: number) => {
    const previous = i === 1 ? 'washer' : 'washer-' + i
    const adjacent = (['left','right'] as const).map(side => ({ next_to: previous, side, distance: 0.05 }))
    return thing(i ? 'washer-' + (i+1) : 'washer', {
      from: 'coinwasher', extra: i > 0,
      options: { stacked: set.stacked && i < Math.ceil(count*0.38), loaded: dice.chance('load ' + i,0.48) },
      place: i ? [...adjacent,...row] : [...row,...sides],
    })
  }
  const { turn } = roomAreas({ front: 1, back: 1, side: 1, group: 2, aisle: 1 })
  const tables = roomGrid(zones.map(z => z.rect), {
    width: 4, depth: 5, turn: 90-turn, limit: 8,
  })
  return {
    things: [
      machine(0), machine(1),
      thing('bench', {
        from: 'bench', extra: true, access: 'seat', options: { width: area < 14 ? 1 : 1.6, back: false },
        place: [...windows.slice(0,12).map(w => ({ under: w.id, distance: 0.1 })),...sides],
      }),
      set.folding && tables.map(({ place },i) => {
        const id = i ? 'fold-' + (i+1) : 'fold'
        return [
          thing(id, {
            from: 'table', options: { width: area < 14 ? 1 : 1.6, depth: 0.7 }, extra: true,
            place: [{ ...place, clear: 0.55 },...(!i ? sides : [])],
          }),
          thing('linen-' + i, { from: 'linen', extra: true, place: { on: id, aside: 0.18 } }),
        ]
      }),
      Array.from({ length: count-2 }, (_,i) => machine(i+2)),
      thing('cart', { from: 'trolley', options: { trays: 2 }, extra: true, place: sides }),
      area > 28 && thing('seat', { from: 'bench', access: 'seat', extra: true, place: sides }),
    ],
    look: { values: { accent: dice.pick('stripe',['#247e87','#c64b35','#3161a3','#e59e33']), wood: '#ccab7e' } },
  }
}
`

export default text
