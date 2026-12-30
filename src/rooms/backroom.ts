/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  serves: {
    type: 'string',
    enum: ['stock', 'bakehouse', 'galley'],
    default: 'stock',
    description: 'Work done behind the street room',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.65,
    description: 'Number of bays and work surfaces',
  },
  cart: {
    type: 'boolean',
    default: true,
    description: 'Trolley beside a delivery door',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const meta = {
  about: 'Behind a shop, a bakehouse, a galley for a café or a store for deliveries from the yard',
  roles: ['backroom'],
  tags: ['industrial', 'city'],
} as const

export const options = {
  serves: { type: 'string', enum: ['stock','bakehouse','galley'], default: 'stock', description: 'Work done behind the street room' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.65, description: 'Number of bays and work surfaces' },
  cart: { type: 'boolean', default: true, description: 'Trolley beside a delivery door' },
} as const

export default function backroom(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area, doors } = where
  const walls = zones.flatMap(z => z.walls).toSorted((a,b) => b.free-a.free).slice(0,12)
  const sides = walls.map(w => w.place)
  const ends = sides.flatMap(p => [0,1,0.5].map(along => ({ ...p, along })))
  const { turn } = roomAreas({ front: 1, back: 1, side: 1, group: 2, aisle: 1 })
  const cells = roomGrid(zones.map(z => z.rect), {
    width: 3.8, depth: 4.5, turn: 90-turn, limit: 10,
  })
  const middle = cells.map(c => ({ ...c.place, clear: 0.46 }))
  const small = area < 14
  const stock = set.serves === 'stock'
  const bake = set.serves === 'bakehouse'
  const count = Math.min(16,Math.ceil(area*(0.07+set.full*0.1)))
  const near = (id: string) => (['left','right'] as const).map(side => ({ next_to: id, side, distance: 0.2 }))
  const byDoor = (i: number) => doors[i] ? near(doors[i]!.id) : []
  const rack = (i: number, place: Place[]) => thing(i ? 'rack-' + i : 'rack', {
    ...(stock ? { from: 'cubes', options: { columns: small ? 2 : 3, rows: 5, inserts: 'baskets' } }
      : { from: 'display', options: { goods: bake ? 'bread' : 'groceries', width: small ? 0.8 : 1.2, levels: 4 } }),
    extra: i > 0, place,
  })
  const table = (id: string, place: Place[], extra: boolean) => thing(id, {
    from: 'table', options: { width: small ? 1.1 : 1.8, depth: small ? 0.65 : 0.85, top: bake ? 'wood' : 'marble' },
    extra, place,
  })
  const board = (id: string, on: string) => thing(id, {
    from: 'dishes', options: { serving: bake ? 'dough' : 'meal' }, extra: true, place: { on },
  })
  const crates = (i: number, place: Place[]) => thing(i ? 'crates-' + i : 'crates', {
    from: 'crates', options: { produce: false }, extra: i > 0, place,
  })
  const cart = set.cart && thing('cart', {
    from: 'trolley', options: { width: 0.6 }, extra: true, place: [...byDoor(1),...ends],
  })
  const kitchen = () => [
    thing(bake ? 'oven' : 'range', {
      ...(bake ? { from: 'deckoven' } : { from: 'rangehood', options: { width: small ? 1.2 : 1.6 } }),
      place: [...sides.map(p => ({ ...p, clear: 0.81 })),...ends],
    }),
    !bake && [
      thing('pass', { from: 'counter', options: { service: 'none', width: small ? 1.1 : 1.7 },
        place: [...byDoor(0),...ends] }),
      thing('dishes', { from: 'dishes', options: { serving: 'plates' }, place: { on: 'pass' } }),
    ],
    table('prep',[...middle,...ends],!bake),
    board('board','prep'),
    bake && rack(0,ends),
    !bake && thing('wash', { from: 'kitchenrun', extra: true,
      options: { width: 2.4, equipment: 'washing', fridge: false }, place: ends.map(p => ({ ...p, clear: 0.72 })) }),
    cart,
    cells.slice(1).map(({ place },i) => [
      table('work-' + i,[place],true), board('board-' + i,'work-' + i),
    ]),
    Array.from({ length: count }, (_,i) => rack(i+1,ends)),
  ]
  return {
    things: stock ? [
      rack(0,ends), crates(0,[...byDoor(1),...ends]), cart,
      cells.map(({ place },i) => crates(i+1,[place,...ends])),
      Array.from({ length: count }, (_,i) => rack(i+1,ends)),
      thing('barrel', { from: 'barrel', extra: true, place: sides }),
    ] : kitchen(),
    look: { values: {
      wood: dice.pick('wood',['#925d35','#bf925e','#7c4c33']), accent: dice.pick('glaze',['#407580','#a4452f','#c08838']),
    } },
  }
}
`

export default text
