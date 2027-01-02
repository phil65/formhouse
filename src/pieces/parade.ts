/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  trim: {
    type: 'string',
    format: 'color',
    default: '#fff2d6',
  },
  roof: {
    type: 'string',
    format: 'color',
    default: '#804332',
  },
  brick: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#a15a42',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Three neighbourhood shops under striped awnings, with flats over the shop windows',
  roles: ['stall'],
  tags: ['suburb', 'brick'],
} as const

export const options = {
  trim: { type: 'string', format: 'color', default: '#fff2d6' },
  roof: { type: 'string', format: 'color', default: '#804332' },
  brick: { type: 'string', means: 'color', format: 'color', default: '#a15a42' },
} as const

export default function parade(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const cream = set.trim
  const glass = '#354852'
  const brick = 'brick:' + set.brick
  const box = (name: string, x: number, y: number, z: number, w: number, d: number, h: number, surface: string) =>
    part(name, { shape: 'box', at: [x, y, z], size: [w, d, h], surface })
  return {
    name: 'Parade of shops',
    parts: [
      box('shops', 0, 0.4, 0, 18, 7, 6.7, brick),
      box('eaves', 0, 0.4, 6.7, 18.5, 7.6, 0.2, cream),
      part('gable', {
        shape: 'outline',
        outline: [
          [-3.5, 0],
          [3.5, 0],
          [0, 2.1],
        ],
        thick: 18,
        at: [0, 0.4, 6.9],
        rotate: [0, 0, 90],
        surface: brick,
      }),
      [-1, 1].map((side) =>
        part('roof ' + side, {
          shape: 'box',
          at: [0, 0.4 + side * 1.89, 7.8],
          size: [18.5, 4.52, 0.18],
          rotate: [-side * 31, 0, 0],
          surface: 'rooftiles:' + set.roof,
        }),
      ),
      [-3, 3].map((x) => box('chimney ' + x, x, 0.65, 8.2, 0.85, 0.7, 1.8, brick)),
      [-6, 0, 6].map((x, i) => {
        const color = ['#335b49', '#8b3632', '#325479'][i]!
        const put: typeof box = (label, dx, y, z, w, d, h, surface) =>
          box(label + ' ' + i, x + dx, y, z, w, d, h, surface)
        return [
          put('surround', 0, -3.18, 0, 5.65, 0.18, 3.54, color),
          put('glass', -0.64, -3.29, 0.45, 3.98, 0.06, 2.09, glass),
          put('door', 2.08, -3.29, 0.14, 1.08, 0.06, 2.4, glass),
          put('sill', -0.64, -3.36, 0.39, 4.14, 0.19, 0.1, cream),
          put('handle', 1.68, -3.36, 1.05, 0.08, 0.08, 0.4, cream),
          put('mullion', -0.64, -3.34, 0.45, 0.07, 0.07, 2.09, color),
          put('cornice', 0, -3.32, 3.52, 5.86, 0.5, 0.16, cream),
          part('sign ' + i, {
            shape: 'text',
            text: ['BAKERY', 'FLORIST', 'CAFÉ'][i]!,
            font: 'serif',
            size: [3.7, 0, 0.52],
            at: [x, -3.28, 2.96],
            surface: cream,
          }),
          Array.from({ length: 15 }, (_, j) =>
            part('stripe ' + i + ' ' + j, {
              shape: 'box',
              size: [0.36, 1.24, 0.065],
              at: [x + 0.36 * (j - 7), -3.85, 2.54],
              rotate: [19, 0, 0],
              surface: j % 2 ? cream : color,
            }),
          ),
          [-1.4, 1.4].map((dx, j) => [
            put('window ' + j, dx, -3.15, 4.21, 1.52, 0.12, 1.92, cream),
            put('pane ' + j, dx, -3.23, 4.32, 1.3, 0.06, 1.7, glass),
            put('bar ' + j, dx, -3.29, 4.32, 0.08, 0.06, 1.7, cream),
            put('rail ' + j, dx, -3.29, 5.43, 1.3, 0.06, 0.08, cream),
          ]),
        ]
      }),
    ],
  }
}
`

export default text
