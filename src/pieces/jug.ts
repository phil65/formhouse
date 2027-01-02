/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  cups: {
    type: 'boolean',
    default: true,
  },
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A glazed earthenware jug and a pair of pewter cups',
  roles: ['jug'],
  tags: ['rustic', 'clay'],
} as const

export const options = {
  cups: { type: 'boolean', default: true },
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function jug(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const glaze = \`ceramic:\${set.accent}\`
  return {
    name: 'Jug',
    parts: [
      part('jug', {
        shape: 'turned',
        profile: [
          [0.6, 0],
          [0.65, 0.07],
          [1, 0.3],
          [0.97, 0.59],
          [0.53, 0.8],
          [0.5, 0.94],
          [0.62, 0.96],
          [0.62, 1],
          [0.5, 1],
          [0.4, 0.84],
        ],
        size: [0.18, 0.18, 0.27],
        surface: glaze,
      }),
      part('handle', {
        shape: 'tube',
        path: [
          [0.04, 0, 0.235],
          [0.13, 0, 0.22],
          [0.09, 0, 0.108],
        ],
        thick: 0.018,
        surface: glaze,
      }),
      set.cups &&
        [-1, 1].map((side) =>
          part('cup ' + side, {
            shape: 'turned',
            profile: [
              [0.8, 0],
              [1, 1],
              [0.92, 1],
              [0.75, 0.15],
            ],
            at: [side * dice.between('place ' + side, 0.15, 0.21), side * 0.12, 0],
            size: [0.1, 0.1, 0.11],
            surface: \`metal:\${set.metal}\`,
          }),
        ),
    ],
  }
}
`

export default text
