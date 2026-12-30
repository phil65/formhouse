/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.55,
    maximum: 1.5,
    default: 1,
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A framed slate with the menu in chalk and a steaming cup',
  roles: ['board'],
  tags: ['wood', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.55, maximum: 1.5, default: 1 },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
} as const

export default function board(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, accent } = set
  const chalk = '#fffae5'
  return {
    name: 'Menu board',
    lift: 1.3,
    parts: [
      part('frame', { shape: 'box', size: [width, 0.045, 0.86], surface: \`wood:\${set.wood}\`, round: 0.01 }),
      part('slate', { shape: 'box', size: [width - 0.07, 0.01, 0.79], at: [0, -0.025, 0.035], surface: '#213633' }),
      part('cup', {
        shape: 'outline',
        outline: [
          [-0.09, 0.71],
          [-0.06, 0.61],
          [0.06, 0.61],
          [0.09, 0.71],
        ],
        thick: 0.006,
        at: [0, -0.032, 0],
        surface: accent,
      }),
      part('ear', { shape: 'ring', size: [0.07, 0.01, 0.07], at: [0.083, -0.033, 0.635], surface: accent }),
      [-1, 0, 1].map((i) =>
        part('steam ' + i, {
          shape: 'tube',
          path: [
            [i * 0.04, -0.035, 0.72],
            [i * 0.04 + 0.01, -0.035, 0.75],
            [i * 0.04, -0.035, 0.78],
          ],
          thick: 0.007,
          surface: chalk,
        }),
      ),
      ['ESPRESSO', 'LATTE', 'MOCHA', 'TEA', dice.pick('cake', ['TART', 'CAKE'])].map((text, i) => [
        part('line ' + i, {
          shape: 'text',
          text,
          size: [((width - 0.16) * text.length) / 12, 0.01, 0.06],
          at: [-(width - 0.16) * (0.5 - text.length / 24), -0.035, 0.49 - i * 0.1],
          surface: chalk,
        }),
        part('price ' + i, {
          shape: 'text',
          text: dice.whole('price ' + i, 2, 5) + '.00',
          size: [width * 0.2, 0.01, 0.055],
          at: [width * 0.4 - 0.07, -0.035, 0.49 - i * 0.1],
          surface: chalk,
        }),
      ]),
    ],
  }
}
`

export default text
