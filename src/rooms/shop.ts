/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  goods: {
    type: 'string',
    enum: ['bread', 'flowers', 'groceries', 'books'],
    default: 'groceries',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.65,
    description: 'How many bays of shelving',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const meta = {
  about: 'A shop with a window display, shelves and islands of goods and a counter for wrapping purchases',
  roles: ['shop'],
  tags: ['village', 'city'],
} as const

export const options = {
  goods: { type: 'string', enum: ['bread', 'flowers', 'groceries', 'books'], default: 'groceries' },
  full: { type: 'number', minimum: 0, maximum: 1, default: 0.65, description: 'How many bays of shelving' },
} as const

export default function shop(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area, windows } = where
  const { goods, full } = set
  const walls = zones
    .flatMap((zone) => zone.walls)
    .toSorted((a, b) => b.free - a.free)
    .slice(0, 12)
  const small = area < 14
  const width = Math.max(1.1, Math.min(1.1 + area * 0.023, 2.4, Math.min(...zones[0]!.size) * 0.58))
  const end = dice.between('end', 0, 0.27)
  const ends = dice.chance('side', 0.5) ? [end, 1 - end] : [1 - end, end]
  const order = dice.whole('wall', 0, Math.max(0, walls.length - 1))
  const service = [...walls.slice(order), ...walls.slice(0, order)].flatMap(({ place }) =>
    [...ends, 0.02, 0.98, 0.5].map((along) => ({ ...place, along, distance: small ? 0.68 : 0.89 })),
  )
  const light = (dice.chance('window', 0.5) ? windows : windows.toReversed()).slice(0, 15)
  const front = light.map(({ id }) => ({ under: id, distance: 0.49 }))
  const shelf = (i: number) => {
    const wide = small ? dice.pick('bay ' + i, [0.8, 0.9, 1]) : dice.pick('bay ' + i, [0.9, 1.1, 1.3, 1.5])
    const place = walls
      .slice(0, 10)
      .filter((w) => w.free >= wide)
      .flatMap((w) => [...ends, 0.5, 0, 1].map((along) => ({ ...w.place, along, clear: 0.55 })))
    return thing('shelf-' + (i + 1), {
      ...(goods === 'books'
        ? { from: 'shelf', options: { width: wide, full: 0.9 } }
        : { from: 'display', options: { width: wide, goods, levels: goods === 'flowers' ? 3 : 4 } }),
      place: i ? place : [...place, ...walls.slice(0, 6).map((w) => ({ ...w.place, clear: 0.54 }))],
      extra: true,
    })
  }
  const islands = zones
    .flatMap(({ rect: [x, y], size: [w, d] }) => {
      const nx = Math.max(1, Math.floor(w / 3.3))
      const ny = Math.max(1, Math.floor(d / 3.3))
      return Array.from({ length: Math.min(10, nx * ny) }, (_, i): Place => {
        const [a, b] = [i % nx, Math.floor(i / nx)]
        return {
          within: [x + (w * a) / nx, y + (d * b) / ny, x + (w * (a + 1)) / nx, y + (d * (b + 1)) / ny],
          center: true,
          clear: 0.68,
          turn: w > d ? 0 : 90,
        }
      })
    })
    .slice(0, 10)
  const bays = Math.min(11, Math.ceil(area * (0.07 + 0.13 * full)))
  const counter = thing('counter', {
    from: 'counter',
    access: 'counter',
    options: { width, service: 'shop' },
    // At the end of a narrow shop the window display can double as the shelf behind the till.
    place: [...service, ...light.map(({ id }) => ({ under: id, distance: 1.7 }))].slice(0, 60),
  })
  const window = thing('window', {
    from: 'display',
    options: { goods, width: small ? dice.between('front', 0.75, 1) : 1.13, levels: 1, window: true },
    place: front,
    extra: true,
  })
  return {
    arrangements: [
      [window, counter],
      [counter, window],
    ],
    things: [
      shelf(0),
      !small &&
        islands.map((p, i) =>
          thing('island-' + (i + 1), {
            from: 'display',
            options: { goods, levels: 1, width: area < 30 ? 1 : 1.6 },
            place: [p, { ...p, turn: p.turn ? 0 : 90, clear: 0.53 }, { ...p, center: false, clear: 0.52 }],
            extra: true,
          }),
        ),
      Array.from({ length: bays - 1 }, (_, i) => shelf(i + 1)),
      area > 30 &&
        thing('second-window', {
          from: 'display',
          options: { goods, width: 1.4, levels: 1, window: true },
          place: front,
          extra: true,
        }),
    ],
    look: {
      values: {
        wood: dice.pick('wood', ['#925d35', '#bf925e', '#7c4c33']),
        accent: dice.pick('paint', ['#316d56', '#c04427', '#d39743']),
      },
    },
  }
}
`

export default text
