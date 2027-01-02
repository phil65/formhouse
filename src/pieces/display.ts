/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.75,
    maximum: 2,
    default: 1.4,
    description: 'Length of each shelf',
  },
  levels: {
    type: 'integer',
    minimum: 1,
    maximum: 5,
    default: 4,
    description: 'Number of shelves',
  },
  window: {
    type: 'boolean',
    default: false,
    description: 'Raise a single tray to sill height and make it narrow',
  },
  goods: {
    type: 'string',
    enum: ['bread', 'flowers', 'groceries', 'books', 'records', 'hardware', 'lamps'],
    default: 'groceries',
    description: 'Stock on the trays',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame and boards',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'One colour of the goods',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A shop display from one tray at the window to five shelves of goods',
  roles: ['display', 'shelf'],
  tags: ['wood', 'city', 'village'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.75, maximum: 2, default: 1.4, description: 'Length of each shelf' },
  levels: { type: 'integer', minimum: 1, maximum: 5, default: 4, description: 'Number of shelves' },
  window: { type: 'boolean', default: false, description: 'Raise a single tray to sill height and make it narrow' },
  goods: { type: 'string', enum: ['bread', 'flowers', 'groceries', 'books', 'records', 'hardware', 'lamps'], default: 'groceries', description: 'Stock on the trays' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame and boards' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'One colour of the goods' },
} as const

export default function display(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, levels, goods, accent } = set
  const wood = \`wood:\${set.wood}\`
  const deep = levels === 1 && !set.window ? 0.74 : 0.42
  const first = levels > 1 ? 0.27 : set.window ? 0.91 : 0.75
  const spacing = goods === 'records' ? 0.35 : goods === 'lamps' && levels === 1 ? 0.44 : 0.31
  const count = Math.floor((width - 0.1) / spacing)
  const span = (width - 0.1) / count
  const tray = (row: number, i: number, y: number, z: number) => {
    const x = (i - (count - 1) / 2) * span
    const id = \`\${row} \${i} \${y}\`
    const color = dice.pick('color ' + id, [accent, '#ce4533', '#e5ad41', '#84a943', '#a14462', '#f0dab2'])
    const box = (name: string, w: number, d: number, h: number, bottom: number, surface: string) =>
      part(name + ' ' + id, { shape: 'box', size: [w, d, h], at: [x, y, bottom], round: 0.005, surface })
    if (goods === 'lamps') return put('lamp ' + id, {
      from: 'tablelamp', at: [x,y,z], options: {
        height: levels === 1 ? 0.55 : 0.35, base: dice.pick('foot ' + id,['bottle','round','slim']),
        shadeShape: dice.pick('shape ' + id,['cone','drum','bell']), soft: color, accent: '#485763',
      },
    })
    if (goods === 'records') return [
      box('sleeves',0.308,0.256,0.3,z,color),
      box('stripe',0.309,0.26,0.025,z+0.247,'#fff2ce'),
      part('vinyl ' + id, { shape: 'cylinder', size: [0.235,0.235,0.01], at: [x,y-0.128,z+0.127], rotate: [90,0,0], surface: '#232329' }),
      part('label ' + id, { shape: 'cylinder', size: [0.081,0.081,0.005], at: [x,y-0.138,z+0.127], rotate: [90,0,0], surface: color }),
      part('edge ' + id, { shape: 'box', size: [0.309,0.005,0.31], at: [x,y-0.11,z],
        repeat: { count: 10, step: [0,0.024,0] }, surface: '#433b40' }),
    ]
    if (goods === 'hardware' && (i+row)%2) return [
      box('block',0.27,0.16,0.082,z,wood),
      [-1,1].map(side => [
        part('haft ' + id + side, { shape: 'cylinder', size: [0.031,0.031,0.205], at: [x+side*0.067,y,z+0.082], surface: color }),
        part('head ' + id + side, { shape: 'box', size: [0.125,0.056,0.06], at: [x+side*0.067,y,z+0.253], surface: 'metal:#505860' }),
      ]),
    ]
    if (goods === 'hardware') return [
      box('toolbox',0.266,0.176,0.142,z,color),
      box('lid',0.272,0.182,0.035,z+0.142,'metal:#485259'),
      box('catch',0.052,0.195,0.055,z+0.113,'metal:#c2c1bb'),
      part('grip ' + id, { shape: 'tube', thick: 0.019, surface: '#383638',
        path: [[x-0.065,y,z+0.17],[x-0.065,y,z+0.233],[x+0.065,y,z+0.233],[x+0.065,y,z+0.17]] }),
    ]
    if (goods === 'books')
      return put('books ' + id, {
        from: 'books',
        at: [x, y, z],
        options: { count: dice.whole('pile ' + id, 2, 4), accent: color },
      })
    if (goods === 'flowers')
      return [
        part('pot ' + id, {
          shape: 'cylinder',
          size: [0.13, 0.13, 0.16],
          top: 1.35,
          at: [x, y, z],
          surface: 'ceramic:#b96145',
        }),
        part('leaves ' + id, { shape: 'sphere', size: [0.26, 0.25, 0.11], at: [x, y, z + 0.135], surface: '#49753d' }),
        Array.from({ length: 6 }, (_, n) => {
          const dx = n === 5 ? 0 : 0.089 * Math.cos((n * 2 * Math.PI) / 5)
          const dy = n === 5 ? 0 : 0.089 * Math.sin((n * 2 * Math.PI) / 5)
          const high = dice.between('stem ' + id + n, 0.25, 0.31)
          return [
            part('stem ' + id + n, {
              shape: 'tube',
              path: [
                [x, y, z + 0.14],
                [x + dx, y + dy, z + high],
              ],
              thick: 0.008,
              surface: '#385b2c',
            }),
            part('bloom ' + id + n, {
              shape: 'sphere',
              size: [0.087, 0.087, 0.079],
              at: [x + dx, y + dy, z + high - 0.034],
              surface: n % 3 ? color : '#f9e3ac',
            }),
          ]
        }),
      ]
    if (goods === 'bread')
      return [
        box('cloth', span - 0.025, 0.32, 0.012, z, 'checked:#fbebc4'),
        [-1, 1].map((side) => [
          part('loaf ' + id + side, {
            shape: 'sphere',
            size: [0.14, 0.3, 0.126],
            at: [x + side * 0.071, y, z + 0.006],
            surface: dice.pick('crust ' + id + side, ['#aa5521', '#dd9341', '#c47831']),
          }),
          [-1, 0, 1].map((k) =>
            part('score ' + id + side + k, {
              shape: 'sphere',
              size: [0.084, 0.02, 0.019],
              at: [x + side * 0.071, y + k * 0.061, z + 0.117 - k * k * 0.006],
              rotate: 17,
              surface: '#f1c47b',
            }),
          ),
        ]),
      ]
    if (row % 2)
      return [-1, 0, 1].map((j) => [
        part('jar ' + id + j, {
          shape: 'cylinder',
          size: [0.094, 0.094, 0.19],
          at: [x + j * 0.1, y, z],
          surface: color,
        }),
        part('label ' + id + j, {
          shape: 'cylinder',
          size: [0.096, 0.096, 0.07],
          at: [x + j * 0.1, y, z + 0.055],
          surface: '#fff2d6',
        }),
        part('lid ' + id + j, {
          shape: 'cylinder',
          size: [0.099, 0.099, 0.024],
          at: [x + j * 0.1, y, z + 0.19],
          surface: 'metal:#ad844d',
        }),
      ])
    return [
      box('crate', span - 0.015, 0.32, 0.114, z, wood),
      box('rim', span - 0.008, 0.33, 0.025, z + 0.085, 'wood:#845433'),
      Array.from({ length: 9 }, (_, j) =>
        part('fruit ' + id + j, {
          shape: 'sphere',
          size: [0.095, 0.095, 0.1],
          at: [
            x + ((j % 3) - 1) * 0.095,
            y + (Math.floor(j / 3) - 1) * 0.095,
            z + dice.between('pile ' + id + j, 0.06, 0.096),
          ],
          surface: color,
        }),
      ),
    ]
  }
  return {
    name: 'Shop display',
    parts: [
      part('post', {
        shape: 'box',
        size: [0.043, 0.043, first + 0.42 * (levels - 1) - 0.035],
        at: [width / 2 - 0.025, deep / 2 - 0.025, 0],
        mirror: 'xy',
        surface: wood,
      }),
      part('rail', {
        shape: 'box',
        size: [width - 0.06, 0.035, 0.08],
        at: [0, deep / 2 - 0.026, first - 0.11],
        mirror: 'y',
        surface: wood,
      }),
      Array.from({ length: levels }, (_, row) => {
        const z = first + row * 0.42
        return [
          part('tray ' + row, {
            shape: 'box',
            size: [width, deep, 0.035],
            at: [0, 0, z - 0.035],
            surface: wood,
            round: 0.006, rest: true,
          }),
          (deep > 0.5 && goods !== 'lamps' ? [-0.175, 0.175] : [0]).map((y) => Array.from({ length: count }, (_, i) => tray(row, i, y, z))),
        ]
      }),
    ],
  }
}
`

export default text
