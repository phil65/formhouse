/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1,
    maximum: 2.4,
    default: 1.55,
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A tool board with a hammer, a handsaw, tongs and a row of chisels',
  roles: ['tools'],
  tags: ['wood', 'metal', 'industrial'],
} as const

export const options = {
  width: { type: 'number', minimum: 1, maximum: 2.4, default: 1.55 },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
} as const

export default function tools(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, accent } = set
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const steel = 'metal:#a7a9a8'
  const left = -width / 2 + 0.14
  const chisels = Math.floor((width - 0.8) / 0.08)
  return {
    name: 'Tool board',
    lift: 1.24,
    parts: [
      part('board', { shape: 'box', size: [width, 0.038, 0.685], at: [0, 0.055, 0], surface: wood, round: 0.01 }),
      part('rail', { shape: 'box', size: [width - 0.05, 0.042, 0.055], at: [0, 0.017, 0.48], surface: metal }),
      part('ledge', { shape: 'box', size: [width, 0.15, 0.026], at: [0, 0, 0.005], surface: wood }),
      part('hammer handle', {
        shape: 'cylinder',
        size: [0.038, 0.038, 0.41],
        at: [left, -0.025, 0.137],
        surface: accent,
      }),
      part('hammer head', {
        shape: 'box',
        size: [0.193, 0.074, 0.074],
        at: [left, -0.022, 0.53],
        surface: metal,
        bevel: 0.008,
      }),
      part('blade', {
        shape: 'outline',
        outline: [
          [-0.038, 0],
          [0.038, 0],
          [0.076, 0.4],
          [-0.038, 0.4],
        ],
        at: [left + 0.2, -0.009, 0.09],
        thick: 0.008,
        surface: steel,
      }),
      part('grip', { shape: 'ring', size: [0.16, 0.036, 0.143], at: [left + 0.214, -0.023, 0.452], surface: accent }),
      [-1, 1].map((side) =>
        part('tongs ' + side, {
          shape: 'tube',
          path: [
            [left + 0.48 + side * 0.078, -0.016, 0.09],
            [left + 0.48, -0.016, 0.42],
            [left + 0.48 - side * 0.066, -0.016, 0.54],
            [left + 0.48 - side * 0.023, -0.016, 0.61],
          ],
          thick: 0.021,
          surface: metal,
        }),
      ),
      Array.from({ length: chisels }, (_, i) => {
        const x = width / 2 - 0.085 - 0.08 * i
        const z = dice.between('edge ' + i, 0.08, 0.26)
        return [
          part('edge ' + i, { shape: 'box', size: [0.034, 0.015, 0.45 - z], at: [x, -0.018, z], surface: steel }),
          part('handle ' + i, {
            shape: 'turned',
            profile: [
              [0.64, 0],
              [1, 0.1],
              [0.8, 0.6],
              [1, 0.9],
              [0.9, 1],
            ],
            size: [0.054, 0.054, 0.18],
            at: [x, -0.027, 0.43],
            surface: i % 2 ? accent : metal,
          }),
        ]
      }),
    ],
  }
}
`

export default text
