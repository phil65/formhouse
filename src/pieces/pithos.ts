/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  high: {
    type: 'number',
    minimum: 0.6,
    maximum: 1.3,
    default: 0.95,
    description: 'Height to the rim in metres',
  },
  clay: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#bf6941',
    description: 'Fired clay of the jar and handles',
  },
  lid: {
    type: 'boolean',
    default: false,
    description: 'Cover the mouth with a wooden disc',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Wood of the lid',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A large earthenware oil jar with loop handles, a rolled lip and raised bands',
  roles: ['storage', 'vase'],
  tags: ['mediterranean', 'clay', 'rustic', 'village'],
} as const

export const options = {
  high: { type: 'number', minimum: 0.6, maximum: 1.3, default: 0.95, description: 'Height to the rim in metres' },
  clay: { type: 'string', means: 'color', format: 'color', default: '#bf6941', description: 'Fired clay of the jar and handles' },
  lid: { type: 'boolean', default: false, description: 'Cover the mouth with a wooden disc' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Wood of the lid' },
} as const

export default function pithos(_: Where, dice: Dice, { high: h, clay, lid, wood }: OptionsOf<typeof options>) {
  const w = h * dice.between('girth', 0.67, 0.76)
  return {
    name: 'Oil jar',
    parts: [
      part('jar', {
        shape: 'turned', size: [w, w, h], surface: clay, material: 'clay',
        profile: [[0.52, 0], [0.79, 0.24], [0.93, 0.43], [0.97, 0.44], [0.97, 0.47], [0.94, 0.48],
          [0.99, 0.64], [1, 0.65], [1, 0.68], [0.97, 0.69], [0.9, 0.79], [0.58, 0.9],
          [0.54, 0.94], [0.64, 0.96], [0.64, 1], [0.49, 1], [0.46, 0.91], [0.78, 0.76], [0.8, 0.48], [0.45, 0.07]],
      }),
      part('handles', { shape: 'tube', thick: w * 0.065, surface: clay, material: 'clay',
        path: [[0.31 * w, 0, 0.875 * h], [0.51 * w, 0, 0.88 * h], [0.55 * w, 0, 0.8 * h], [0.47 * w, 0, 0.69 * h]],
        repeat: { count: 4, around: 'z' } }),
      lid && part('lid', { shape: 'cylinder', size: [0.69 * w, 0.69 * w, 0.035], at: [0, 0, h], surface: 'wood:' + wood, rest: true }),
    ],
  }
}
`

export default text
