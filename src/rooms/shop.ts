/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  goods: {
    type: 'string',
    enum: ['bread', 'flowers', 'groceries', 'books', 'records', 'hardware', 'lamps'],
    default: 'groceries',
    description: 'Trade and stock',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.65,
    description: 'How many bays of shelving',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where } from 'formhouse/room'

export const meta = {
  about: 'A bakery, florist, grocer or shop for books, records, hardware or lamps',
  roles: ['shop'],
  tags: ['village', 'city'],
} as const

export const options = {
  goods: { type: 'string', enum: ['bread','flowers','groceries','books','records','hardware','lamps'], default: 'groceries', description: 'Trade and stock' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.65, description: 'How many bays of shelving' },
} as const

export default function shop(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area, windows } = where
  const { goods, full } = set
  const small = area < 14
  const walls = zones.flatMap(z => z.walls).toSorted((a,b) => b.free-a.free).slice(0,12)
  const sides = walls.map(w => w.place)
  const { back, turn } = roomAreas({ front: 1.8, back: 2.4, side: 1, group: 2, aisle: 1 })
  const end = dice.chance('side',0.5) ? 0.05 : 0.95
  const bays = sides.flatMap(p => [end,1-end,0.5].map(along => ({ ...p, along })))
  const street = walls.find(w => w.windows.length && w.doors.length)
  const light = windows.toSorted((a,b) => Number(street?.windows.includes(b.id) ?? false)
    - Number(street?.windows.includes(a.id) ?? false)).slice(0,12)
  const front = light.map(w => ({ under: w.id, distance: 0.48 }))
  const width = Math.min(2.6,1.1 + area*0.022)
  const service = goods === 'bread' ? [...sides,back.place] : [back.place,...sides]
  const counter = (length: number, distance: number) => thing('counter', {
    from: 'counter', access: 'counter', options: { width: length, service: 'shop' },
    place: service.flatMap(p => [0.5,end,1-end].map(along => ({ ...p, along, distance }))),
  })
  const window = thing('window', {
    from: 'display', extra: true,
    options: { goods, width: small ? 0.8 : Math.min(1.7,light[0]?.width ?? 1.2), levels: 1, window: true },
    place: front.map(p => ({ ...p, turn: 180 })),
  })
  // Baking trays belong on the working side of the counter.
  const behind: Place = { next_to: 'counter', side: 'behind', distance: 0.87 }
  const shelf = (i: number) => {
    const wide = small ? 0.8 : dice.pick('bay ' + i,[1,1.2,1.4])
    const place = goods === 'bread' && !i ? [behind,...bays] : bays
    return thing('shelf-' + (i+1), {
      ...(goods === 'books'
        ? { from: 'shelf', options: { width: wide, height: 2.2, full: 0.9 } }
        : { from: 'display', options: { width: wide, goods, levels: goods === 'flowers' ? 2 : 4 } }),
      extra: true, place,
    })
  }
  const browse = goods === 'records' || goods === 'books'
  const cells = roomGrid(zones.map(z => z.rect), {
    width: browse ? 3.2 : 3.8, depth: goods === 'records' ? 2.4 : 3.5, turn: 90-turn, limit: 10,
  })
  const island = (i: number, p: Place) => thing('island-' + (i+1), {
    from: 'display', options: { goods, levels: 1, width: area < 30 ? 1 : 1.6 },
    extra: true, place: [{ ...p, clear: 0.48 },{ ...p, turn, clear: 0.36 },...(!i ? sides : [])],
  })
  const beside = (['left','right'] as const).map(side => ({ next_to: 'counter', side, distance: 0.05 }))
  const count = Math.min(14,Math.ceil(area*(0.075+0.12*full)))
  const goodsOnShow = (): Things => {
    if (goods === 'bread') return [
      thing('cakes', { from: 'cakecase', extra: true, options: { width: area < 25 ? 1 : 1.6 }, place: [...beside,...bays] }),
      ...cells.slice(0,2).map(({ place },i) => island(i,place)),
      thing('bread-cart', { from: 'trolley', extra: true, place: sides }),
    ]
    if (goods === 'flowers' || goods === 'groceries') {
      const flowers = goods === 'flowers'
      return [
        !flowers && thing('scales', { from: 'scales', options: { fruit: true }, extra: true, place: { on: 'counter' } }),
        thing('stand', { from: flowers ? 'flowersteps' : 'crates', extra: true, place: [...beside,...sides] }),
        cells.map(({ place },i) => !i ? island(i,place) : thing('stand-' + i, {
          from: flowers ? 'flowersteps' : 'crates', extra: true,
          place: [{ ...place, clear: 0.45 },...bays],
        })),
        flowers && zones.slice(0,4).map((z,i) => thing('palm-' + i, { from: 'plant', extra: true, place: z.corners })),
      ]
    }
    if (goods === 'hardware') return [
      thing('tools', { from: 'tools', extra: true, place: sides }),
      thing('parts', { from: 'apothecary', options: { columns: 4, bottles: false }, extra: true, place: sides }),
      cells.map(({ place },i) => island(i,place)),
      thing('cart', { from: 'trolley', extra: true, place: sides }),
      thing('delivery', { from: 'crates', options: { produce: false }, extra: true, place: sides }),
    ]
    if (goods === 'lamps') return cells.map(({ place },i) => [
      thing('light-' + i, {
        from: 'pendant', extra: true, place,
        options: { lights: dice.whole('lights ' + i,1,3), shade: i%2 ? 'cone' : 'dome', drop: i%2 ? 0.65 : 0.8 },
      }),
      island(i,place),
      thing('standard-' + i, { from: 'floorlamp', extra: true, place: bays }),
    ])
    return [
      goods === 'records' && thing('listen', { from: 'recordplayer', extra: true, place: sides }),
      thing('reading', {
        from: 'armchair', access: 'seat', extra: true,
        place: [
          ...(goods === 'records' ? [{ next_to: 'listen', side: 'front' as const, turn: 180, distance: 0.72 }] : []),
          ...zones.flatMap(z => z.corners).slice(0,32),...sides,
        ],
      }),
      cells.map(({ place },i) => island(i,place)),
      goods === 'books' && thing('ladder', { from: 'ladder', extra: true, place: { next_to: 'shelf-1', side: 'front' } }),
      thing('light', { from: 'floorlamp', extra: true,
        place: (['left','right'] as const).map(side => ({ next_to: 'reading', side, distance: 0.08 })) }),
    ]
  }
  return {
    arrangements: [
      [window,counter(width,small ? 0.76 : 1.35)],
      [counter(1.1,0.72),window],
    ],
    things: [
      shelf(0),
      !small && goodsOnShow(),
      Array.from({ length: count-1 }, (_,i) => shelf(i+1)),
    ],
    look: { values: {
      wood: dice.pick('wood',['#925d35','#bf925e','#7c4c33']),
      accent: dice.pick('paint',['#316d56','#c04427','#d39743']),
    } },
  }
}
`

export default text
